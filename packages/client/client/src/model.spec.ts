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

import { describe, expect, it } from 'vitest';
import { GEdge } from './model';

describe('GEdge', () => {
    it('maps coordinates relative to the top-left corner of its routing points', () => {
        const edge = new GEdge();
        edge.routingPoints = [
            { x: 30, y: 50 },
            { x: 10, y: 80 }
        ];
        expect(edge.localToParent({ x: 5, y: 7, width: 20, height: 10 })).toEqual({ x: 15, y: 57, width: 20, height: 10 });
        expect(edge.parentToLocal({ x: 15, y: 57 })).toEqual({ x: 5, y: 7, width: -1, height: -1 });
    });

    it('keeps coordinates unchanged without routing points', () => {
        const edge = new GEdge();
        edge.routingPoints = [];
        expect(edge.localToParent({ x: 5, y: 7, width: 20, height: 10 })).toEqual({ x: 5, y: 7, width: 20, height: 10 });
        expect(edge.parentToLocal({ x: 5, y: 7 })).toEqual({ x: 5, y: 7, width: -1, height: -1 });
    });
});
