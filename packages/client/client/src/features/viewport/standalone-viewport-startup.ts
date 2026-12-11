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
import {
    Bounds,
    Disposable,
    DisposableCollection,
    FitToScreenAction,
    IActionDispatcher,
    ILogger,
    InitializeCanvasBoundsAction,
    TYPES,
    ViewerOptions
} from '@eclipse-glsp/sprotty';
import { inject, injectable, preDestroy } from 'inversify';
import { EditorContextService } from '../../base/editor-context-service';
import { IDiagramStartup } from '../../base/model/diagram-loader';

/**
 * Keeps the canvas bounds current when the diagram element moves or changes size without the window resizing,
 * e.g. in a split pane or below a panel that collapses. sprotty re-reads them on `window.resize` only.
 * Integrations that report the bounds themselves (like the Theia widget) do not need it.
 */
@injectable()
export class CanvasBoundsTracker implements IDiagramStartup, Disposable {
    @inject(TYPES.IActionDispatcher)
    protected actionDispatcher: IActionDispatcher;

    @inject(TYPES.ViewerOptions)
    protected viewerOptions: ViewerOptions;

    @inject(EditorContextService)
    protected editorContext: EditorContextService;

    @inject(TYPES.ILogger)
    protected logger: ILogger;

    protected toDispose = new DisposableCollection();

    postModelInitialization(): void {
        // Looked up now rather than earlier, since the first render replaces the base div.
        const element = document.getElementById(this.viewerOptions.baseDiv);
        if (!element) {
            return;
        }
        const update = (): void => this.updateCanvasBounds(element);
        // The ancestors as well, since a parent that moves the element without resizing it changes the bounds too.
        const observer = new ResizeObserver(update);
        for (let current: HTMLElement | null = element; current; current = current.parentElement) {
            observer.observe(current);
        }
        // Captured, so scrolling in any ancestor is seen.
        document.addEventListener('scroll', update, { capture: true, passive: true });
        this.toDispose.push(
            Disposable.create(() => {
                observer.disconnect();
                document.removeEventListener('scroll', update, { capture: true });
            })
        );
    }

    protected updateCanvasBounds(element: HTMLElement): void {
        const box = element.getBoundingClientRect();
        // A hidden element measures zero, and bounds of zero size would cull every shape (eclipse-sprotty/sprotty#596).
        if (box.width === 0 || box.height === 0) {
            return;
        }
        const bounds = { x: box.left + window.scrollX, y: box.top + window.scrollY, width: box.width, height: box.height };
        // Every scroll on the page lands here and each dispatch redraws the diagram, so unchanged bounds are skipped.
        if (Bounds.equals(bounds, this.editorContext.canvasBounds)) {
            return;
        }
        this.actionDispatcher
            .dispatch(InitializeCanvasBoundsAction.create(bounds))
            .catch((err: unknown) => this.logger.error(this, 'Failed to update the canvas bounds', err));
    }

    @preDestroy()
    dispose(): void {
        this.toDispose.dispose();
    }
}

/**
 * Fits the diagram into the viewport once the initial model is shown, so a model larger than the element is not cut off.
 * It only zooms out (`maxZoom: 1`), so a small model keeps its size.
 */
@injectable()
export class InitialFitToScreen implements IDiagramStartup {
    @inject(TYPES.IActionDispatcher)
    protected actionDispatcher: IActionDispatcher;

    protected fitOptions: { padding?: number; maxZoom?: number; animate?: boolean } = { padding: 24, maxZoom: 1, animate: false };

    async postModelInitialization(): Promise<void> {
        await this.actionDispatcher.dispatch(FitToScreenAction.create([], this.fitOptions));
    }
}
