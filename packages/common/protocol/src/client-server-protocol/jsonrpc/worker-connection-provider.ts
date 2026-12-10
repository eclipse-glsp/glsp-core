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

// The reader and writer of `vscode-jsonrpc/browser`, which this module cannot import since the package root is loaded in Node too.
class WorkerMessageReader extends AbstractMessageReader {
    protected readonly onData = new Emitter<Message>();

    constructor(worker: Worker) {
        super();
        worker.addEventListener('error', event => this.fireError(event));
        worker.onmessage = event => this.onData.fire(event.data);
    }

    listen(callback: DataCallback): Disposable {
        return this.onData.event(callback);
    }
}

class WorkerMessageWriter extends AbstractMessageWriter {
    protected errorCount = 0;

    constructor(protected readonly worker: Worker) {
        super();
        worker.addEventListener('error', event => this.fireError(event));
    }

    async write(message: Message): Promise<void> {
        try {
            this.worker.postMessage(message);
        } catch (error) {
            this.errorCount++;
            this.fireError(error, message, this.errorCount);
            throw error;
        }
    }

    end(): void {
        /** no-op */
    }
}

export class GLSPWebWorkerProvider {
    protected worker: Worker;

    constructor(protected url: string) {}

    protected createWebWorker(url: string): Worker {
        return new Worker(url);
    }

    listen(handler: GLSPConnectionHandler): MessageConnection {
        this.worker = this.createWebWorker(this.url);
        const wwConnection = createMessageConnection(new WorkerMessageReader(this.worker), new WorkerMessageWriter(this.worker));

        handler.logger?.warn('GLSPWebWorkerProvider Initializing!');
        handler.onConnection?.(wwConnection);

        return wwConnection;
    }
}
