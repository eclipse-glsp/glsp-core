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
import { LabeledAction } from '@eclipse-glsp/sprotty';
import { expect, it } from 'vitest';
import { GlspCommandPalette } from './command-palette';

class TestCommandPalette extends GlspCommandPalette {
    render(item: LabeledAction, value: string): HTMLDivElement {
        return this.renderLabeledActionSuggestion(item, value);
    }
}

it('renders command palette labels and icons as text while preserving matched emphasis', () => {
    const palette = new TestCommandPalette();
    const label = 'Create Edge to <b>bold</b>';
    const icon = '"><b>icon</b><span class="';
    const rendered = palette.render({ label, icon, actions: [] }, 'edge');

    expect([...rendered.querySelectorAll('*')].map(child => child.tagName)).toEqual(['SPAN', 'EM']);
    expect(rendered.querySelector('span')?.className).toBe(`icon codicon codicon-${icon}`);
    expect(rendered.querySelector('em')?.textContent).toBe('Edge');
    expect(rendered.textContent?.replace(/\u00a0/g, ' ')).toBe(label);
});
