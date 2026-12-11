/********************************************************************************
 * Copyright (c) 2023-2026 EclipseSource and others.
 *
 * This program and the accompanying materials are made available under the
 * terms of the Eclipse Public License v. 2.0 which is available at
 * http://www.eclipse.org/legal/epl-2.0.
 *
 * This Source Code may also be made available under the following Secondary
 * Licenses when the conditions for such availability set forth in the Eclipse
 * Public License v. 2.0 are satisfied: GNU General Public License, version 2
 * with the GNU Classpath Exception which is available at
 * https://www.gnu.org/software/classpath/license.html.
 *
 * SPDX-License-Identifier: EPL-2.0 OR GPL-2.0 WITH Classpath-exception-2.0
 ********************************************************************************/

import { createWebSocketConnection, Disposable, Emitter, MaybePromise, WebSocketWrapper } from '@eclipse-glsp/protocol';
import * as crypto from 'crypto';
import * as http from 'http';
import { inject, injectable } from 'inversify';
import * as net from 'net';
import * as jsonrpc from 'vscode-jsonrpc';
import { WebSocket, WebSocketServer } from 'ws';
import { JsonRpcGLSPServerLauncher } from '../../common/launch/jsonrpc-server-launcher';
import { Logger } from '../../common/utils/logger';
import { isLoopbackHost } from './loopback-host';

export interface WebSocketServerOptions {
    host?: string;
    port?: number;
    path: string;
    /**
     * Origins that may connect in addition to the loopback ones, e.g. `https://glsp.example.com`. Needed if pages of
     * another origin connect to the server, e.g. through a reverse proxy. Each entry must be an `http` or `https` origin
     * (see {@link normalizeOrigin}); the launcher throws otherwise.
     */
    allowedOrigins?: string[];
    /**
     * Token that clients have to pass as the {@link CONNECTION_TOKEN_PARAMETER} query parameter of the web socket URL.
     * Defaults to the {@link CONNECTION_TOKEN_ENVIRONMENT_VARIABLE} environment variable; an unset or blank token accepts
     * any client. Hand it to the server through a channel others cannot read, e.g. the environment of the server process,
     * never as a command line argument, which other users of the machine can read.
     */
    connectionToken?: string;
}

export interface ResolvedWebSocketServerOptions {
    host?: string;
    port: number;
    path: string;
    server: http.Server;
    allowedOrigins?: string[];
    connectionToken?: string;
}

export interface WebsocketConnectionData {
    socket: WebSocket;
    connection: jsonrpc.MessageConnection;
}

/** An accepted web socket together with the upgrade request it was negotiated with. */
export interface AcceptedWebSocket {
    socket: WebSocket;
    /** The handshake request, the only place where its headers and query are still available. */
    request: http.IncomingMessage;
}

/** Query parameter of the web socket URL that carries the connection token. */
export const CONNECTION_TOKEN_PARAMETER = 'token';

/** Environment variable through which the process that starts the server can hand it a connection token. */
export const CONNECTION_TOKEN_ENVIRONMENT_VARIABLE = 'GLSP_CONNECTION_TOKEN';

const STATUS_UPGRADE_REQUIRED = 426;

@injectable()
export class WebSocketServerLauncher extends JsonRpcGLSPServerLauncher<WebSocketServerOptions> {
    @inject(Logger)
    protected override logger: Logger;

    protected server?: WebSocketServer;

    /**
     * The HTTP server the web socket server is mounted on.
     *
     * Held separately because `ws` only closes an HTTP server it created itself, so releasing the socket is up to us.
     */
    protected httpServer?: http.Server;

    /** Normalized origins accepted in addition to the loopback ones, see {@link WebSocketServerOptions.allowedOrigins}. */
    protected allowedOrigins: string[] = [];

    /** Token that clients have to pass, see {@link WebSocketServerOptions.connectionToken}. */
    protected connectionToken?: string;

    protected onConnectionEmitter = new Emitter<AcceptedWebSocket>();

    /**
     * Fires for every web socket the server accepts, before the JSON-RPC connection is built on it.
     *
     * A listener must not consume the socket. Subscribe before {@link start} to observe the first connection; the
     * subscription outlives an individual launch and is disposed by the caller.
     */
    readonly onConnection = this.onConnectionEmitter.event;

    protected override getServerSocket(): net.Server | undefined {
        return this.httpServer;
    }

    protected override registerDisposables(): void {
        super.registerDisposables();
        this.toDispose.push(
            Disposable.create(() => {
                this.server?.close();
                // `ws` leaves an HTTP server it did not create itself listening, so close ours explicitly.
                this.httpServer?.close();
                this.httpServer = undefined;
            })
        );
    }

    protected async run(options: WebSocketServerOptions): Promise<void> {
        this.resetListening();
        const resolvedOptions = await this.resolveOptions(options);
        if (!this.running) {
            // Shut down while the options were being resolved, so release the socket they already bound.
            resolvedOptions.server.close();
            return;
        }
        this.httpServer = resolvedOptions.server;
        this.allowedOrigins = resolvedOptions.allowedOrigins ?? [];
        const token = resolvedOptions.connectionToken;
        this.connectionToken = token?.trim() ? token : undefined;
        this.server = new WebSocketServer({
            server: resolvedOptions.server,
            path: resolvedOptions.path,
            verifyClient: (info, callback) => this.verifyClient(info, callback)
        });
        const endpoint = `ws://${resolvedOptions.host}:${resolvedOptions.port}:${resolvedOptions.path}`;
        this.logger.info(`The GLSP Websocket launcher is ready to accept new client requests on endpoint '${endpoint}'`);
        console.log(this.startupCompleteMessage.concat(resolvedOptions.port.toString()));

        this.observeListening(resolvedOptions.server);
        this.server.on('connection', (ws, request) => this.acceptConnection(ws, request));

        const server = this.server;
        return new Promise((resolve, reject) => {
            server.on('close', () => resolve(undefined));
            server.on('error', error => reject(error));
        });
    }

    /** Settles {@link listening} from the HTTP server, which may already be bound by the time we get here. */
    protected observeListening(server: http.Server): void {
        if (server.listening) {
            this.settleListening(server);
            return;
        }
        server.on('listening', () => this.settleListening(server));
        server.on('error', error => this.handleError(error));
    }

    /**
     * Takes up a web socket the server accepted. Observers are notified before the socket is read from.
     *
     * @param socket  The accepted web socket.
     * @param request The upgrade request the socket was negotiated with.
     */
    protected acceptConnection(socket: WebSocket, request: http.IncomingMessage): void {
        this.onConnectionEmitter.fire({ socket, request });
        this.createServerInstance(this.createConnection(socket));
    }

    /**
     * Rejects an upgrade with HTTP 403 if {@link checkOrigin} fails, as the Java server does, and with HTTP 401 if
     * {@link checkConnectionToken} fails.
     */
    protected verifyClient(
        // `ws` types the origin as always present, but it is undefined if the header is missing.
        info: { origin?: string; req: http.IncomingMessage },
        callback: (result: boolean, code?: number) => void
    ): void {
        if (!this.checkOrigin(info.origin)) {
            callback(false, 403);
        } else if (!this.checkConnectionToken(info.req)) {
            callback(false, 401);
        } else {
            callback(true);
        }
    }

    /**
     * Accepts upgrades from `http` and `https` origins on a loopback host on any
     * port, and from the {@link WebSocketServerOptions.allowedOrigins}. This prevents web pages of other origins from
     * connecting to a server that listens on localhost. Override to change the policy.
     *
     * Requests without an `Origin` header are accepted. Browsers always send the header on web socket upgrades, so a
     * missing header indicates a non-browser client (e.g. a Node.js process), which could set any origin it likes anyway.
     *
     * @param origin The `Origin` header of the upgrade request, if any.
     */
    protected checkOrigin(origin: string | undefined): boolean {
        return origin === undefined || isLoopbackOrigin(origin) || this.allowedOrigins.includes(origin.toLowerCase());
    }

    /**
     * Accepts the upgrade if no {@link WebSocketServerOptions.connectionToken connection token} is configured, or if the
     * request URL carries it as its only {@link CONNECTION_TOKEN_PARAMETER} query parameter.
     *
     * @param request The upgrade request.
     */
    protected checkConnectionToken(request: http.IncomingMessage): boolean {
        if (!this.connectionToken) {
            return true;
        }
        const tokens = new URL(request.url ?? '', 'http://localhost').searchParams.getAll(CONNECTION_TOKEN_PARAMETER);
        return tokens.length === 1 && tokensEqual(tokens[0], this.connectionToken);
    }

    protected createConnection(socket: WebSocket): jsonrpc.MessageConnection {
        return createWebSocketConnection(wrapWebSocket(socket));
    }

    protected async resolveOptions(options: WebSocketServerOptions): Promise<ResolvedWebSocketServerOptions> {
        const port = !options.port || options.port === 0 ? await getFreePort() : options.port;
        const path = options.path.startsWith('/') ? options.path : `/${options.path}`;
        const server = this.createHttpServer(port, options.host);

        const connectionToken = options.connectionToken ?? process.env[CONNECTION_TOKEN_ENVIRONMENT_VARIABLE];
        return { ...options, port, path, server, connectionToken };
    }

    protected createHttpServer(port: number, host?: string): http.Server {
        const server = http.createServer((req, res) => {
            const body = http.STATUS_CODES[STATUS_UPGRADE_REQUIRED];

            res.writeHead(426, {
                'Content-Length': body?.length,
                'Content-Type': 'text/plain'
            });
            res.end(body);
        });
        server.listen(port, host);
        // Set server timeout to infinite
        server.setTimeout(0);
        return server;
    }

    override start(options: WebSocketServerOptions): MaybePromise<void> {
        // Validate before the launcher changes state or binds its HTTP server.
        const allowedOrigins = options.allowedOrigins?.map(normalizeOrigin);
        super.start({ ...options, allowedOrigins });
    }
}

/**
 * Whether the given origin is an `http` or `https` origin on a loopback host.
 *
 * @param origin The serialized origin, e.g. the value of an `Origin` header.
 */
export function isLoopbackOrigin(origin: string): boolean {
    try {
        const url = new URL(origin);
        return (url.protocol === 'http:' || url.protocol === 'https:') && isLoopbackHost(url.hostname);
    } catch {
        return false;
    }
}

/**
 * Serializes an origin the way browsers send it in the `Origin` header: lower-case scheme and host, and the port only if
 * it is not the default port of the scheme. A trailing path is ignored, so `https://GLSP.example.com:443/` becomes
 * `https://glsp.example.com`.
 *
 * @param origin An `http` or `https` origin.
 * @throws Error if the value is not an `http` or `https` origin, e.g. `null`, the origin of sandboxed and opaque documents.
 */
export function normalizeOrigin(origin: string): string {
    let url: URL;
    try {
        url = new URL(origin.trim());
    } catch {
        throw new Error(`Not an http or https origin: ${origin}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`Not an http or https origin: ${origin}`);
    }
    return url.origin;
}

// Compares digests so the comparison time depends neither on the matching prefix nor on the token length.
function tokensEqual(actual: string, expected: string): boolean {
    const digest = (value: string): Buffer => crypto.createHash('sha256').update(value).digest();
    return crypto.timingSafeEqual(digest(actual), digest(expected));
}

async function getFreePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.listen(0, () => {
            const address = srv.address();
            if (!address || typeof address === 'string') {
                reject(new Error('Could not address to compute a free port'));
                return;
            }
            srv.close(() => resolve(address.port));
        });
    });
}
/**
 * Creates a {@link WebSocketWrapper} for the given plain WebSocket
 * @param socket The socket to wrap
 */
export function wrapWebSocket(socket: WebSocket): WebSocketWrapper {
    return {
        send: content => socket.send(content),
        onMessage: cb => socket.on('message', cb),
        onClose: cb => socket.on('close', cb),
        onError: cb => socket.on('error', cb),
        dispose: () => socket.close()
    };
}
