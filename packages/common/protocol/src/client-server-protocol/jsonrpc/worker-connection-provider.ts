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
import {
    AbstractMessageReader,
    AbstractMessageWriter,
    DataCallback,
    Disposable,
    Emitter,
    Message,
    MessageConnection,
    createMessageConnection
} from 'vscode-jsonrpc';
import { GLSPConnectionHandler } from './ws-connection-provider';

/**
 * The end of a `postMessage` pipe a worker connection runs on: a `Worker`, a `MessagePort` or the global scope of a worker.
 */
export interface WorkerMessageTarget {
    postMessage(message: unknown): void;
    addEventListener(type: string, listener: (event: Event) => void): void;
    removeEventListener(type: string, listener: (event: Event) => void): void;
    /** Present on a `MessagePort`, which delivers nothing to `addEventListener` listeners until it is started. */
    start?(): void;
}

/**
 * Posted by a {@link WorkerMessageWriter} when its connection is disposed, since neither end of a `postMessage` pipe reports
 * that the other one went away.
 */
export const WORKER_CONNECTION_CLOSED_MSG = '[GLSP]:Connection closed.';

/**
 * A `vscode-jsonrpc` {@link MessageReader} that reads messages from a {@link WorkerMessageTarget}. It closes when the other
 * end posts {@link WORKER_CONNECTION_CLOSED_MSG} and skips any other string, such as the server's startup message.
 */
export class WorkerMessageReader extends AbstractMessageReader {
    protected readonly onData = new Emitter<Message>();
    protected closedByPeer = false;
    protected readonly messageListener = (event: Event): void => this.handleMessage((event as MessageEvent).data);
    protected readonly errorListener = (event: Event): void => this.fireError(event);

    constructor(protected readonly target: WorkerMessageTarget) {
        super();
        target.addEventListener('message', this.messageListener);
        target.addEventListener('error', this.errorListener);
        target.start?.();
    }

    /** Whether the other end has closed the connection, in which case this end must not signal its own close. */
    get peerClosed(): boolean {
        return this.closedByPeer;
    }

    listen(callback: DataCallback): Disposable {
        return this.onData.event(callback);
    }

    protected handleMessage(data: unknown): void {
        if (this.closedByPeer) {
            return;
        }
        if (data === WORKER_CONNECTION_CLOSED_MSG) {
            this.closedByPeer = true;
            this.fireClose();
        } else if (typeof data !== 'string') {
            this.onData.fire(data as Message);
        }
    }

    override dispose(): void {
        super.dispose();
        this.target.removeEventListener('message', this.messageListener);
        this.target.removeEventListener('error', this.errorListener);
        this.onData.dispose();
    }
}

/**
 * A `vscode-jsonrpc` {@link MessageWriter} that writes messages to a {@link WorkerMessageTarget}. Disposing it, which disposing
 * its connection does, posts {@link WORKER_CONNECTION_CLOSED_MSG} unless the given reader of the same connection has already
 * received the other end's.
 */
export class WorkerMessageWriter extends AbstractMessageWriter {
    protected errorCount = 0;
    protected closeSignalled = false;

    constructor(
        protected readonly target: WorkerMessageTarget,
        protected readonly reader?: WorkerMessageReader
    ) {
        super();
    }

    async write(message: Message): Promise<void> {
        try {
            this.target.postMessage(message);
        } catch (error) {
            this.errorCount++;
            this.fireError(error, message, this.errorCount);
            throw error;
        }
    }

    end(): void {
        /** no-op */
    }

    override dispose(): void {
        super.dispose();
        if (!this.closeSignalled && !this.reader?.peerClosed) {
            this.closeSignalled = true;
            this.target.postMessage(WORKER_CONNECTION_CLOSED_MSG);
        }
    }
}

export class GLSPWebWorkerProvider {
    /** The worker {@link listen} created from the URL, unset when the provider was given a target. */
    protected worker?: Worker;
    protected readonly url?: string;
    protected readonly target?: WorkerMessageTarget;

    /**
     * @param urlOrTarget The URL of the server's worker script, from which {@link listen} creates the worker, or the end of a
     * `postMessage` pipe to a server that is already running, such as a transferred `MessagePort`.
     */
    constructor(urlOrTarget: string | WorkerMessageTarget) {
        if (typeof urlOrTarget === 'string') {
            this.url = urlOrTarget;
        } else {
            this.target = urlOrTarget;
        }
    }

    protected createWebWorker(url: string): Worker {
        return new Worker(url);
    }

    listen(handler: GLSPConnectionHandler): MessageConnection {
        const target = this.target ?? (this.worker = this.createWebWorker(this.url ?? ''));
        const reader = new WorkerMessageReader(target);
        const wwConnection = createMessageConnection(reader, new WorkerMessageWriter(target, reader));

        handler.logger?.warn('GLSPWebWorkerProvider Initializing!');
        handler.onConnection?.(wwConnection);

        return wwConnection;
    }
}
