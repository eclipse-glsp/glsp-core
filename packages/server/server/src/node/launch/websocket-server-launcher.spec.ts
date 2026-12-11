/********************************************************************************
 * Copyright (c) 2026 EclipseSource and others.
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
import { GLSPServer } from '@eclipse-glsp/protocol';
import { Container } from 'inversify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createAppModule } from '../di/app-module';
import { waitForReachable } from '../test/port-util';
import { defaultLaunchOptions } from './cli-parser';
import {
    AcceptedWebSocket,
    CONNECTION_TOKEN_ENVIRONMENT_VARIABLE,
    isLoopbackOrigin,
    normalizeOrigin,
    WebSocketServerLauncher
} from './websocket-server-launcher';

const serverPort = 5009;
const serverPath = 'test';

function createLauncher(): WebSocketServerLauncher {
    const serverStub = {
        initialize: vi.fn().mockResolvedValue({}),
        initializeClientSession: vi.fn().mockResolvedValue(undefined),
        disposeClientSession: vi.fn().mockResolvedValue(undefined),
        process: vi.fn(),
        shutdown: vi.fn(),
        addListener: vi.fn().mockReturnValue(true),
        removeListener: vi.fn().mockReturnValue(true)
    } as unknown as GLSPServer;

    const appContainer = new Container();
    appContainer.load(createAppModule(defaultLaunchOptions));
    appContainer.bind(GLSPServer).toConstantValue(serverStub);
    return appContainer.resolve(WebSocketServerLauncher);
}

function connect(query = '', origin?: string): WebSocket {
    return new WebSocket(`ws://localhost:${serverPort}/${serverPath}${query}`, { origin });
}

/** Resolves with `open` if the handshake succeeds, or with the HTTP status the server rejected it with. */
function handshakeResult(client: WebSocket): Promise<'open' | number> {
    return new Promise((resolve, reject) => {
        client.on('open', () => resolve('open'));
        client.on('unexpected-response', (_request, response) => resolve(response.statusCode ?? -1));
        client.on('error', reject);
    });
}

describe('test WebSocketServerLauncher', () => {
    let launcher: WebSocketServerLauncher | undefined;

    afterEach(() => {
        launcher?.shutdown();
        launcher = undefined;
    });

    it('resolves the address it is listening on', async () => {
        launcher = createLauncher();
        const listening = launcher.listening;

        launcher.start({ port: serverPort, path: serverPath });

        await expect(listening).resolves.toMatchObject({ port: serverPort });
        expect(launcher.port).toBe(serverPort);
    });

    it('rejects invalid allowed origins before binding and can start afterwards', async () => {
        launcher = createLauncher();

        expect(() => launcher!.start({ port: serverPort, path: serverPath, allowedOrigins: ['glsp.example.com'] })).toThrow();
        expect(launcher.port).toBeUndefined();
        await waitForReachable(serverPort, false);

        launcher.start({ port: serverPort, path: serverPath, allowedOrigins: ['https://glsp.example.com'] });
        await expect(launcher.listening).resolves.toMatchObject({ port: serverPort });
    });

    it('releases the server socket again when a restarted launcher is shut down', async () => {
        launcher = createLauncher();

        launcher.start({ port: serverPort, path: serverPath });
        await waitForReachable(serverPort, true);
        launcher.shutdown();
        await waitForReachable(serverPort, false);

        launcher.start({ port: serverPort, path: serverPath });
        await waitForReachable(serverPort, true);
        launcher.shutdown();
        await waitForReachable(serverPort, false);
    });

    it('releases the server socket when shut down while still starting up', async () => {
        launcher = createLauncher();

        launcher.start({ port: serverPort, path: serverPath });
        launcher.shutdown();

        await waitForReachable(serverPort, false);
    });

    it('notifies observers of every accepted connection with its upgrade request', async () => {
        launcher = createLauncher();
        const accepted: AcceptedWebSocket[] = [];
        launcher.onConnection(connection => accepted.push(connection));

        launcher.start({ port: serverPort, path: serverPath });
        await launcher.listening;

        const client = connect('?client=42');
        try {
            await new Promise<void>((resolve, reject) => {
                client.on('open', () => resolve());
                client.on('error', reject);
            });
            await vi.waitFor(() => expect(accepted).toHaveLength(1));
            expect(accepted[0].request.url).toContain('client=42');
        } finally {
            client.close();
        }
    });

    it.each([
        ['without an origin', undefined],
        ['from a loopback origin', 'http://localhost:3000'],
        ['from a 127.0.0.1 origin', 'http://127.0.0.1:3000'],
        ['from another 127.0.0.0/8 origin', 'http://127.55.0.1:3000']
    ])('accepts connections %s', async (_name, origin) => {
        launcher = createLauncher();
        launcher.start({ port: serverPort, path: serverPath });
        await launcher.listening;

        const client = connect('', origin);
        try {
            await expect(handshakeResult(client)).resolves.toBe('open');
        } finally {
            client.close();
        }
    });

    it('rejects connections from non-loopback origins', async () => {
        launcher = createLauncher();
        launcher.start({ port: serverPort, path: serverPath });
        await launcher.listening;

        const client = connect('', 'https://evil.example');
        try {
            await expect(handshakeResult(client)).resolves.toBe(403);
        } finally {
            client.terminate();
        }
    });

    it('rejects connections from the opaque null origin', async () => {
        launcher = createLauncher();
        launcher.start({ port: serverPort, path: serverPath });
        await launcher.listening;

        const client = connect('', 'null');
        try {
            await expect(handshakeResult(client)).resolves.toBe(403);
        } finally {
            client.terminate();
        }
    });

    it.each([
        ['accepts', 'https://GLSP.example.com', 'open'],
        ['rejects', 'https://other.example.com', 403]
    ])('%s connections depending on the allowed origins (%s)', async (_name, origin, expected) => {
        launcher = createLauncher();
        launcher.start({ port: serverPort, path: serverPath, allowedOrigins: ['https://glsp.example.com:443/'] });
        await launcher.listening;

        const client = connect('', origin);
        try {
            await expect(handshakeResult(client)).resolves.toBe(expected);
        } finally {
            client.terminate();
        }
    });

    it.each([
        ['accepts the matching token', '?token=secret', 'open'],
        ['rejects a missing token', '', 401],
        ['rejects a wrong token', '?token=wrong', 401],
        ['rejects a repeated token parameter', '?token=wrong&token=secret', 401]
    ])('%s if a connection token is configured', async (_name, query, expected) => {
        launcher = createLauncher();
        launcher.start({ port: serverPort, path: serverPath, connectionToken: 'secret' });
        await launcher.listening;

        const client = connect(query, 'http://localhost:3000');
        try {
            await expect(handshakeResult(client)).resolves.toBe(expected);
        } finally {
            client.terminate();
        }
    });

    it.each([
        ['requires the token from the environment', undefined, '', 401],
        ['accepts the token from the environment', undefined, '?token=from-env', 'open'],
        ['lets an explicit empty token disable the environment token', '', '', 'open']
    ])('%s', async (_name, connectionToken, query, expected) => {
        vi.stubEnv(CONNECTION_TOKEN_ENVIRONMENT_VARIABLE, 'from-env');
        launcher = createLauncher();
        launcher.start({ port: serverPort, path: serverPath, connectionToken });
        await launcher.listening;

        const client = connect(query);
        try {
            await expect(handshakeResult(client)).resolves.toBe(expected);
        } finally {
            client.terminate();
            vi.unstubAllEnvs();
        }
    });
});

describe('normalizeOrigin', () => {
    it.each([
        ['https://GLSP.example.com/', 'https://glsp.example.com'],
        ['https://glsp.example.com:443', 'https://glsp.example.com'],
        ['http://glsp.example.com:80', 'http://glsp.example.com'],
        ['http://glsp.example.com:8080', 'http://glsp.example.com:8080'],
        [' https://glsp.example.com ', 'https://glsp.example.com']
    ])('%s -> %s', (origin, expected) => {
        expect(normalizeOrigin(origin)).toBe(expected);
    });

    it.each(['null', '', 'glsp.example.com', 'file:///tmp/a.html', 'vscode-webview://abc', 'not a uri'])('rejects %s', origin => {
        expect(() => normalizeOrigin(origin)).toThrow();
    });
});

describe('isLoopbackOrigin', () => {
    it.each([
        ['http://localhost:12345', true],
        ['http://127.0.0.1:12345', true],
        ['http://127.55.0.1:12345', true],
        ['http://localhost', true],
        ['https://localhost:8443', true],
        ['http://[::1]:12345', true],
        ['http://LOCALHOST:12345', true],
        ['https://example.com', false],
        ['http://localhost.example.com', false],
        ['http://127.0.0.1.nip.io:12345', false],
        ['http://127.example.com:12345', false],
        ['file://localhost', false],
        ['vscode-webview://abc', false],
        ['null', false],
        ['', false]
    ])('%s -> %s', (origin, expected) => {
        expect(isLoopbackOrigin(origin)).toBe(expected);
    });
});
