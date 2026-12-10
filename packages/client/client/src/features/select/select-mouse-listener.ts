/********************************************************************************
 * Copyright (c) 2019-2026 EclipseSource and others.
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
    Action,
    BringToFrontAction,
    findParentByFeature,
    GModelElement,
    GRoutingHandle,
    isCtrlOrCmd,
    isSelectable,
    SelectAction,
    SelectMouseListener,
    TYPES
} from '@eclipse-glsp/sprotty';
import { inject, injectable, optional } from 'inversify';
import { Ranked } from '../../base/ranked';
import { SelectableElement } from '../../utils/gmodel-util';
import { GResizeHandle } from '../change-bounds/model';
import { IChangeBoundsManager } from '../tools/change-bounds/change-bounds-manager';

/**
 * Ranked select mouse listener that is executed before default mouse listeners when using the RankedMouseTool.
 * This ensures that default mouse listeners are working on a model that has selection changes already applied.
 *
 * A plain click, a click on the canvas and a click without drag on a selected element replace the selection
 * with `deselectAll`, which `SelectCommand` resolves when it runs. They do not use the elements collected by
 * sprotty's `collectElementsToDeselect`, whose `selected` flags can be stale while earlier commands are queued.
 * Only a click on a routing handle still deselects what `collectElementsToDeselect` returns.
 */
@injectable()
export class RankedSelectMouseListener extends SelectMouseListener implements Ranked {
    rank: number = Ranked.DEFAULT_RANK - 100; /* we want to be executed before all default mouse listeners */

    @inject(TYPES.IChangeBoundsManager) @optional() readonly changeBoundsManager?: IChangeBoundsManager;

    protected override handleSelectTarget(
        selectableTarget: SelectableElement,
        deselectedElements: GModelElement[],
        event: MouseEvent
    ): (Action | Promise<Action>)[] {
        // A plain click replaces the selection when the command runs, since the selected flags read now
        // can be stale while earlier commands are still queued. A routing handle keeps its edge selected.
        const keepOthers = isCtrlOrCmd(event) || selectableTarget instanceof GRoutingHandle;
        const result: Action[] = [];
        result.push(
            SelectAction.create({
                selectedElementsIDs: [selectableTarget.id],
                deselectedElementsIDs: keepOthers ? deselectedElements.map(e => e.id) : true
            })
        );
        result.push(BringToFrontAction.create([selectableTarget.id]));

        return result;
    }

    protected override handleDeselectTarget(selectableTarget: SelectableElement, event: MouseEvent): (Action | Promise<Action>)[] {
        const result: Action[] = [];
        result.push(SelectAction.create({ selectedElementsIDs: [], deselectedElementsIDs: [selectableTarget.id] }));
        return result;
    }

    protected override handleDeselectAll(deselectedElements: GModelElement[], event: MouseEvent): (Action | Promise<Action>)[] {
        const result: Action[] = [];
        // Like a plain click, deselect what is selected when the command runs
        result.push(SelectAction.setSelection([]));
        return result;
    }

    protected override handleButton(target: GModelElement, event: MouseEvent): (Action | Promise<Action>)[] | undefined {
        if (target instanceof GResizeHandle && this.changeBoundsManager?.useSymmetricResize(event)) {
            // avoid de-selecting elements when resizing with a modifier key
            return [];
        }
        return super.handleButton(target, event);
    }

    override mouseDown(target: GModelElement, event: MouseEvent): (Action | Promise<Action>)[] {
        // sprotty keeps wasSelected from an earlier click when a button or resize handle takes the mouse down
        this.wasSelected = false;
        return super.mouseDown(target, event);
    }

    override mouseUp(target: GModelElement, event: MouseEvent): (Action | Promise<Action>)[] {
        const selectableTarget = findParentByFeature(target, isSelectable);
        if (
            event.button === 0 &&
            this.wasSelected &&
            !this.hasDragged &&
            selectableTarget !== undefined &&
            !(selectableTarget instanceof GRoutingHandle)
        ) {
            // A click without drag on an element that looks selected selects only that element.
            // Keeping the others would rely on selected flags that can be stale (see handleSelectTarget).
            this.isMouseDown = false;
            return [SelectAction.setSelection([selectableTarget.id])];
        }
        return super.mouseUp(target, event);
    }
}
