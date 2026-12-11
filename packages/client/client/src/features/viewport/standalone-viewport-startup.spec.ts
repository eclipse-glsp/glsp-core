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
import { Action, Bounds, FitToScreenAction, InitializeCanvasBoundsAction } from '@eclipse-glsp/sprotty';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasBoundsTracker, InitialFitToScreen } from './standalone-viewport-startup';

interface FakeElement {
    parentElement: FakeElement | null;
    box: Bounds;
    getBoundingClientRect(): { left: number; top: number; width: number; height: number };
}

function fakeElement(box: Bounds, parentElement: FakeElement | null = null): FakeElement {
    return {
        parentElement,
        box,
        getBoundingClientRect() {
            return { left: this.box.x, top: this.box.y, width: this.box.width, height: this.box.height };
        }
    };
}

describe('CanvasBoundsTracker', () => {
    let observed: FakeElement[];
    let observerCallback: () => void;
    let disconnect: ReturnType<typeof vi.fn>;
    let scrollListeners: Set<unknown>;
    let dispatched: Action[];
    let canvasBounds: Bounds;
    let element: FakeElement;
    let parent: FakeElement;
    let tracker: CanvasBoundsTracker;

    beforeEach(() => {
        observed = [];
        disconnect = vi.fn();
        scrollListeners = new Set();
        dispatched = [];
        canvasBounds = Bounds.EMPTY;
        parent = fakeElement({ x: 0, y: 0, width: 800, height: 600 });
        element = fakeElement({ x: 10, y: 20, width: 400, height: 300 }, parent);
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(callback: () => void) {
                    observerCallback = callback;
                }
                observe(target: FakeElement): void {
                    observed.push(target);
                }
                disconnect = disconnect;
            }
        );
        vi.stubGlobal('window', { scrollX: 5, scrollY: 7 });
        vi.stubGlobal('document', {
            getElementById: (id: string) => (id === 'sprotty' ? element : null),
            addEventListener: (_type: string, listener: unknown) => scrollListeners.add(listener),
            removeEventListener: (_type: string, listener: unknown) => scrollListeners.delete(listener)
        });
        tracker = Object.assign(new CanvasBoundsTracker(), {
            actionDispatcher: {
                dispatch: (action: Action) => {
                    dispatched.push(action);
                    return Promise.resolve();
                }
            },
            viewerOptions: { baseDiv: 'sprotty' },
            editorContext: {
                get canvasBounds() {
                    return canvasBounds;
                }
            },
            logger: { error: vi.fn() }
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('observes the diagram element and its ancestors and listens to scrolling', () => {
        tracker.postModelInitialization();
        expect(observed).toEqual([element, parent]);
        expect(scrollListeners.size).toBe(1);
    });

    it('sends the page bounds of the element when it changes', () => {
        tracker.postModelInitialization();
        observerCallback();
        expect(dispatched).toEqual([InitializeCanvasBoundsAction.create({ x: 15, y: 27, width: 400, height: 300 })]);
    });

    it('skips bounds equal to the current canvas bounds', () => {
        canvasBounds = { x: 15, y: 27, width: 400, height: 300 };
        tracker.postModelInitialization();
        observerCallback();
        expect(dispatched).toEqual([]);
    });

    it('skips a zero-size element', () => {
        element.box = { x: 10, y: 20, width: 0, height: 300 };
        tracker.postModelInitialization();
        observerCallback();
        expect(dispatched).toEqual([]);
    });

    it('stops observing on dispose', () => {
        tracker.postModelInitialization();
        tracker.dispose();
        expect(disconnect).toHaveBeenCalledOnce();
        expect(scrollListeners.size).toBe(0);
    });
});

describe('InitialFitToScreen', () => {
    it('fits the diagram without zooming in', async () => {
        const dispatch = vi.fn(() => Promise.resolve());
        const fit = Object.assign(new InitialFitToScreen(), { actionDispatcher: { dispatch } });
        await fit.postModelInitialization();
        expect(dispatch).toHaveBeenCalledWith(FitToScreenAction.create([], { padding: 24, maxZoom: 1, animate: false }));
    });
});
