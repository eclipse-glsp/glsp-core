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
    ContextMenuProviderRegistry,
    FeatureModule,
    IContextMenuService,
    IContextMenuServiceProvider,
    TYPES,
    bindAsService
} from '@eclipse-glsp/sprotty';
import { interfaces } from 'inversify';
import { GLSPContextMenuMouseListener } from './glsp-context-menu-mouse-listener';
import { ServerContextMenuItemProvider } from './server-context-menu-provider';

export const contextMenuModule = new FeatureModule(
    bind => {
        bind(TYPES.IContextMenuServiceProvider).toProvider<IContextMenuService>(createContextMenuServiceProvider());

        bindAsService(bind, TYPES.MouseListener, GLSPContextMenuMouseListener);
        bind(TYPES.IContextMenuProviderRegistry).to(ContextMenuProviderRegistry);
        bindAsService(bind, TYPES.IContextMenuItemProvider, ServerContextMenuItemProvider);
    },
    { featureId: Symbol('contextMenu') }
);

/**
 * Creates the provider of the {@link IContextMenuService}, which falls back to a no-op service when none is bound.
 * @param warnIfUnbound Whether the fallback logs a warning, for setups that are expected to bind a service.
 */
export function createContextMenuServiceProvider(warnIfUnbound = true): (context: interfaces.Context) => IContextMenuServiceProvider {
    return context => async () => {
        if (context.container.isBound(TYPES.IContextMenuService)) {
            return context.container.get<IContextMenuService>(TYPES.IContextMenuService);
        }
        if (warnIfUnbound) {
            console.warn("'TYPES.IContextMenuService' is not bound. Use no-op implementation instead");
        }
        return { show: () => {} };
    };
}
