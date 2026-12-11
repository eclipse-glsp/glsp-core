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
import { LabeledAction, ValidationStatus } from '@eclipse-glsp/sprotty';
import { describe, expect, it } from 'vitest';
import { appendHighlightedText } from '../../utils/html-utils';
import { AutoCompleteWidget } from './auto-complete-widget';
import { ValidationDecorator } from './validation-decorator';

class TestAutoCompleteWidget extends AutoCompleteWidget {
    render(item: LabeledAction, value: string): HTMLDivElement {
        return this.renderSuggestions(item, value);
    }
}

const tagNames = (element: Element): string[] => [...element.querySelectorAll('*')].map(child => child.tagName);
const highlights = (element: Element): string[] => [...element.querySelectorAll('em')].map(em => em.textContent ?? '');
const text = (element: Element): string => (element.textContent ?? '').replace(/\u00a0/g, ' ');

describe('auto-complete rendering', () => {
    const widget = new TestAutoCompleteWidget({}, { provideSuggestions: async () => [] }, { executeFromSuggestion: () => {} });

    it('renders labels and icons as text while preserving matched emphasis', () => {
        const label = '[task] <b>bold</b> &amp;';
        const icon = '"><b>icon</b><span class="';
        const rendered = widget.render({ label, icon, actions: [] }, 'task');

        expect(tagNames(rendered)).toEqual(['SPAN', 'EM']);
        expect(rendered.querySelector('span')?.className).toBe(`icon ${icon}`);
        expect(text(rendered)).toBe(label);
        expect(highlights(rendered)).toEqual(['task']);
    });

    it('renders validation errors and warnings as text', () => {
        const container = document.createElement('div');
        const decorator = new ValidationDecorator(container);
        const message = '<b>bold</b> &amp;';

        decorator.decorateValidationResult({ severity: ValidationStatus.Severity.ERROR, message });
        const decoration = container.querySelector('.validation-decorator')!;
        expect(tagNames(decoration)).toEqual(['SPAN']);
        expect(decoration.textContent).toBe(` ${message}`);

        decorator.decorateValidationResult({ severity: ValidationStatus.Severity.WARNING, message: `${message}!` });
        expect(decoration.childNodes).toHaveLength(2);
        expect(tagNames(decoration)).toEqual(['SPAN']);
        expect(decoration.querySelector('span')?.className).toBe(decorator.warningIconClasses);
        expect(decoration.textContent).toBe(` ${message}!`);
    });
});

describe('appendHighlightedText', () => {
    const render = (label: string, filter: string): HTMLDivElement => {
        const element = document.createElement('div');
        appendHighlightedText(element, label, filter);
        return element;
    };

    it('highlights several words case-insensitively', () => {
        const rendered = render('Create Edge to Task', 'edge TASK');
        expect(highlights(rendered)).toEqual(['Edge', 'Task']);
        expect(text(rendered)).toBe('Create Edge to Task');
    });

    it('treats regular expression characters in the filter literally', () => {
        const rendered = render('a.b (c) a+b', '(c) a+b');
        expect(highlights(rendered)).toEqual(['(c)', 'a+b']);
        expect(text(rendered)).toBe('a.b (c) a+b');
    });

    it('renders the plain label for an empty or blank filter', () => {
        for (const filter of ['', '  ']) {
            const rendered = render('Create  Edge', filter);
            expect(tagNames(rendered)).toEqual([]);
            expect(text(rendered)).toBe('Create  Edge');
        }
    });
});
