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
import { Action, GNode, SelectAction } from '@eclipse-glsp/sprotty';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GGraph } from '../../model';
import { RankedSelectMouseListener } from './select-mouse-listener';

function createRoot(...nodeIds: string[]): GGraph {
    const root = new GGraph();
    root.id = 'root';
    root.type = 'graph';
    root.features = new Set<symbol>(GGraph.DEFAULT_FEATURES);
    for (const nodeId of nodeIds) {
        const node = new GNode();
        node.id = nodeId;
        node.type = 'node';
        node.features = new Set<symbol>(GNode.DEFAULT_FEATURES);
        root.add(node);
    }
    return root;
}

function mouseEvent(options: { ctrlKey?: boolean } = {}): MouseEvent {
    return { button: 0, ctrlKey: options.ctrlKey ?? false, metaKey: false } as MouseEvent;
}

function selectActions(actions: (Action | Promise<Action>)[]): SelectAction[] {
    return actions.filter((action): action is SelectAction => SelectAction.is(action));
}

describe('RankedSelectMouseListener', () => {
    // isCtrlOrCmd reads the user agent
    beforeAll(() => vi.stubGlobal('window', { navigator: { userAgent: 'Linux' } }));
    afterAll(() => vi.unstubAllGlobals());

    it('should replace the selection on a plain click, whatever the selected flags say', () => {
        const root = createRoot('a', 'b');
        // Stale flag: a is selected in the SelectionService, but its flag was not written yet
        const listener = new RankedSelectMouseListener();

        const actions = selectActions(listener.mouseDown(root.index.getById('b')!, mouseEvent()));

        expect(actions).toHaveLength(1);
        expect(actions[0].selectedElementsIDs).toEqual(['b']);
        expect(actions[0].deselectAll).toBe(true);
    });

    it('should select only the clicked element when it looks selected already', () => {
        const root = createRoot('a', 'b');
        const nodeA = root.index.getById('a') as GNode;
        const nodeB = root.index.getById('b') as GNode;
        nodeA.selected = true;
        nodeB.selected = true;
        const listener = new RankedSelectMouseListener();

        expect(listener.mouseDown(nodeB, mouseEvent())).toEqual([]);
        const actions = selectActions(listener.mouseUp(nodeB, mouseEvent()));

        expect(actions).toHaveLength(1);
        expect(actions[0].selectedElementsIDs).toEqual(['b']);
        expect(actions[0].deselectAll).toBe(true);
    });

    it('should keep the other elements selected on a Ctrl-click', () => {
        const root = createRoot('a', 'b');
        (root.index.getById('a') as GNode).selected = true;
        const listener = new RankedSelectMouseListener();

        const actions = selectActions(listener.mouseDown(root.index.getById('b')!, mouseEvent({ ctrlKey: true })));

        expect(actions).toHaveLength(1);
        expect(actions[0].selectedElementsIDs).toEqual(['b']);
        expect(actions[0].deselectAll).toBe(false);
        expect(actions[0].deselectedElementsIDs).toEqual([]);
    });

    it('should deselect everything on a click on the canvas', () => {
        const root = createRoot('a');
        const listener = new RankedSelectMouseListener();

        listener.mouseDown(root, mouseEvent());
        const actions = selectActions(listener.mouseUp(root, mouseEvent()));

        expect(actions).toHaveLength(1);
        expect(actions[0].selectedElementsIDs).toEqual([]);
        expect(actions[0].deselectAll).toBe(true);
    });
});
