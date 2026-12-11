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
import { Container, ContainerModule } from 'inversify';
import { describe, expect, it } from 'vitest';
import { ActionDispatcher } from '../../actions/action-dispatcher';
import { Logger } from '../../utils/logger';
import { ProgressService } from '../progress/progress-service';
import { ModelState } from './model-state';
import { ModelSubmissionHandler } from './model-submission-handler';
import { RequestModelActionHandler } from './request-model-action-handler';
import { SourceModelStorage } from './source-model-storage';

describe('RequestModelActionHandler', () => {
    it('should replace the loading status with an error status when loading the source model fails', async () => {
        const dispatched: Action[] = [];
        let progressEnded = 0;
        const container = new Container();
        container.load(
            new ContainerModule(bind => {
                bind(Logger).toConstantValue({ debug: () => undefined } as unknown as Logger);
                bind(ModelState).toConstantValue({ setAll: () => undefined } as unknown as ModelState);
                bind(SourceModelStorage).toConstantValue({
                    loadSourceModel: () => Promise.reject(new Error('load failed'))
                } as unknown as SourceModelStorage);
                bind(ActionDispatcher).toConstantValue({
                    dispatch: (action: Action) => {
                        dispatched.push(action);
                        return Promise.resolve();
                    }
                } as unknown as ActionDispatcher);
                bind(ProgressService).toConstantValue({ start: () => ({ end: () => progressEnded++ }) } as unknown as ProgressService);
                bind(ModelSubmissionHandler).toConstantValue({
                    submitInitialModel: () => Promise.resolve([])
                } as unknown as ModelSubmissionHandler);
            })
        );
        const handler = container.resolve(RequestModelActionHandler);

        await expect(handler.execute(RequestModelAction.create())).rejects.toThrow('load failed');

        const statuses = dispatched.filter(StatusAction.is).map(status => [status.severity, status.message]);
        expect(statuses).toEqual([
            ['INFO', 'Model loading in progress'],
            ['ERROR', 'Failed to load the model: load failed']
        ]);
        expect(progressEnded).toBe(1);
    });
});
