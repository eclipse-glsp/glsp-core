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
/**
 * @vitest-environment happy-dom
 */
import { expect, it } from 'vitest';
import { AvailableShortcutsUIExtension } from './available-shortcuts-extension';

class TestAvailableShortcutsUIExtension extends AvailableShortcutsUIExtension {
    renderShortcuts(shortcuts: string[]): HTMLElement {
        return this.getShortcutHTML(shortcuts);
    }
}

it('renders registered shortcut labels as text inside kbd elements', () => {
    const extension = new TestAvailableShortcutsUIExtension();
    const shortcut = '<b>bold</b>';
    const rendered = extension.renderShortcuts(['Ctrl', shortcut]);

    expect(rendered.querySelectorAll('b')).toHaveLength(0);
    expect([...rendered.querySelectorAll('kbd')].map(key => key.textContent)).toEqual(['Ctrl', shortcut]);
    expect(rendered.textContent).toBe(`Ctrl + ${shortcut}`);
});
