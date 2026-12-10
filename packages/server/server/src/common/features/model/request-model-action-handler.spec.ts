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
import { Action, RequestModelAction, StatusAction } from '@eclipse-glsp/protocol';
import { describe, expect, it } from 'vitest';
import { RequestModelActionHandler } from './request-model-action-handler';

describe('RequestModelActionHandler', () => {
    it('should clear the loading status when loading the source model fails', async () => {
        const dispatched: Action[] = [];
        let progressEnded = 0;
        const handler = Object.assign(new RequestModelActionHandler(), {
            logger: { debug: () => undefined },
            modelState: { setAll: () => undefined },
            sourceModelStorage: { loadSourceModel: () => Promise.reject(new Error('load failed')) },
            actionDispatcher: {
                dispatch: (action: Action) => {
                    dispatched.push(action);
                    return Promise.resolve();
                }
            },
            progressService: { start: () => ({ end: () => progressEnded++ }) },
            submissionHandler: { submitInitialModel: () => Promise.resolve([]) }
        });

        await expect(handler.execute(RequestModelAction.create())).rejects.toThrow('load failed');

        const statuses = dispatched.filter(StatusAction.is).map(status => status.severity);
        expect(statuses).toEqual(['INFO', 'NONE']);
        expect(progressEnded).toBe(1);
    });
});
