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
import { afterEach, describe, expect, it } from 'vitest';
import { MessageConnection, RequestType, createMessageConnection } from 'vscode-jsonrpc/node';
import { WORKER_CONNECTION_CLOSED_MSG, WorkerMessageReader, WorkerMessageTarget, WorkerMessageWriter } from './worker-connection-provider';

const echo = new RequestType<string, string, void>('echo');

function connect(target: WorkerMessageTarget): MessageConnection {
    const reader = new WorkerMessageReader(target);
    const connection = createMessageConnection(reader, new WorkerMessageWriter(target, reader));
    connection.onRequest(echo, text => text);
    connection.listen();
    return connection;
}

function closed(connection: MessageConnection): Promise<void> {
    return new Promise(resolve => connection.onClose(() => resolve()));
}

describe('Worker message reader and writer', () => {
    let channel: MessageChannel;
    const connections: MessageConnection[] = [];

    function open(target: WorkerMessageTarget): MessageConnection {
        const connection = connect(target);
        connections.push(connection);
        return connection;
    }

    afterEach(() => {
        connections.splice(0).forEach(connection => connection.dispose());
        channel.port1.close();
        channel.port2.close();
    });

    it('should carry requests both ways over a MessageChannel', async () => {
        channel = new MessageChannel();
        const client = open(channel.port1);
        const server = open(channel.port2);

        expect(await client.sendRequest(echo, 'from client')).toBe('from client');
        expect(await server.sendRequest(echo, 'from server')).toBe('from server');
    });

    it('should close the other end when one connection is disposed', async () => {
        channel = new MessageChannel();
        const client = open(channel.port1);
        const server = open(channel.port2);
        const serverClosed = closed(server);

        client.dispose();

        await serverClosed;
    });

    it('should not signal a close back to a later connection on the same port', async () => {
        channel = new MessageChannel();
        const client = open(channel.port1);
        const server = open(channel.port2);
        const serverClosed = closed(server);
        client.dispose();
        await serverClosed;
        server.dispose();

        let laterClientClosed = false;
        const laterClient = open(channel.port1);
        laterClient.onClose(() => (laterClientClosed = true));
        open(channel.port2);

        // A close posted by the server's dispose would arrive before this answer
        expect(await laterClient.sendRequest(echo, 'still open')).toBe('still open');
        expect(laterClientClosed).toBe(false);
    });

    it('should skip strings other than the close signal, such as the server startup message', async () => {
        channel = new MessageChannel();
        const reader = new WorkerMessageReader(channel.port1);
        const received: unknown[] = [];
        const notification = { jsonrpc: '2.0', method: 'after startup' };
        const delivered = new Promise<void>(resolve =>
            reader.listen(message => {
                received.push(message);
                resolve();
            })
        );

        channel.port2.postMessage('[GLSP-Server]:Startup completed.');
        channel.port2.postMessage(notification);
        await delivered;

        expect(received).toEqual([notification]);
        reader.dispose();
    });

    it('should close on the close signal', async () => {
        channel = new MessageChannel();
        const client = open(channel.port1);
        const clientClosed = closed(client);

        channel.port2.postMessage(WORKER_CONNECTION_CLOSED_MSG);

        await clientClosed;
    });
});
