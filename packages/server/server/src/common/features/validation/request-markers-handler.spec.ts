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

import { GGraph } from '@eclipse-glsp/graph';
import { Marker, MarkersReason, RequestMarkersAction, SetMarkersAction } from '@eclipse-glsp/protocol';
import { Container, ContainerModule } from 'inversify';
import { beforeEach, describe, expect, it } from 'vitest';
import { GModelIndex } from '../model/gmodel-index';
import { ModelState } from '../model/model-state';
import { ModelValidator } from './model-validator';
import { RequestMarkersHandler } from './request-markers-handler';

class RecordingValidator implements ModelValidator {
    readonly reasons: (string | undefined)[] = [];

    validate(_elements: unknown[], reason?: string): Marker[] {
        this.reasons.push(reason);
        return [];
    }
}

describe('RequestMarkersHandler', () => {
    let validator: RecordingValidator;
    let handler: RequestMarkersHandler;

    beforeEach(() => {
        const root = new GGraph();
        root.id = 'root';
        root.type = 'graph';
        const index = new GModelIndex();
        index.indexRoot(root);
        validator = new RecordingValidator();

        const container = new Container();
        container.load(
            new ContainerModule(bind => {
                bind(ModelValidator).toConstantValue(validator);
                bind(ModelState).toConstantValue({ root, index } as unknown as ModelState);
            })
        );
        handler = container.resolve(RequestMarkersHandler);
    });

    async function answerReason(reason?: string): Promise<string | undefined> {
        const [answer] = await handler.execute(RequestMarkersAction.create(['root'], { reason }));
        expect(SetMarkersAction.is(answer)).toBe(true);
        return (answer as SetMarkersAction).reason;
    }

    it('answers with the requested reason', async () => {
        expect(await answerReason(MarkersReason.LIVE)).toBe(MarkersReason.LIVE);
        expect(await answerReason('custom')).toBe('custom');
        expect(validator.reasons).toEqual([MarkersReason.LIVE, 'custom']);
    });

    it('validates and answers as batch without a requested reason', async () => {
        expect(await answerReason()).toBe(MarkersReason.BATCH);
        expect(validator.reasons).toEqual([MarkersReason.BATCH]);
    });
});
