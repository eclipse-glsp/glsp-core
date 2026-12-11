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
import { FeatureModule, IContextMenuService, TYPES } from '@eclipse-glsp/sprotty';
import { Container } from 'inversify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initializeDiagramContainer } from './default-modules';
import { CanvasBoundsTracker, InitialFitToScreen } from './features/viewport/standalone-viewport-startup';
import { standaloneInitialFitModule } from './features/viewport/viewport-modules';
import { STANDALONE_MODULE_CONFIG } from './standalone-modules';

describe('standalone modules', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    function contextMenuService(...extra: FeatureModule[]): Promise<IContextMenuService> {
        const container = initializeDiagramContainer(new Container(), { add: extra }, STANDALONE_MODULE_CONFIG);
        return container.get<() => Promise<IContextMenuService>>(TYPES.IContextMenuServiceProvider)();
    }

    it('fall back to a no-op context menu without a warning', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const service = await contextMenuService();
        expect(() => service.show([], { x: 0, y: 0 })).not.toThrow();
        expect(warn).not.toHaveBeenCalled();
    });

    it("use the application's context menu when it binds one", async () => {
        const own: IContextMenuService = { show: vi.fn() };
        const service = await contextMenuService(new FeatureModule(bind => bind(TYPES.IContextMenuService).toConstantValue(own)));
        expect(service).toBe(own);
    });

    it('fit the diagram on load unless the application removes the initial fit module', () => {
        const withFit = initializeDiagramContainer(new Container(), STANDALONE_MODULE_CONFIG);
        expect(withFit.isBound(InitialFitToScreen)).toBe(true);

        const withoutFit = initializeDiagramContainer(new Container(), STANDALONE_MODULE_CONFIG, { remove: standaloneInitialFitModule });
        expect(withoutFit.isBound(InitialFitToScreen)).toBe(false);
        expect(withoutFit.isBound(CanvasBoundsTracker)).toBe(true);
    });
});
