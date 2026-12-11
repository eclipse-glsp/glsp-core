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
import { AnyObject, hasNumberProp } from '@eclipse-glsp/sprotty';

/**
 * Parses trusted HTML into an element. Callers must not pass untrusted text,
 * because the browser interprets the input as markup.
 */
export function createElementFromHTML(html: string): HTMLElement | undefined {
    const template = document.createElement('template');
    html = html.trim(); // Never return a text node of whitespace as the result
    template.innerHTML = html;
    const node = template.content.firstChild;
    if (node && node instanceof HTMLElement) {
        return node as HTMLElement;
    }
    return undefined;
}

/**
 * Appends `text` to `container` as text nodes and wraps case-insensitive matches of the space-separated
 * `filter` words in `<em>` elements. The text is never parsed as markup, so it may contain untrusted data.
 */
export function appendHighlightedText(container: HTMLElement, text: string, filter: string): void {
    // Non-breaking spaces keep consecutive spaces of labels visible.
    const appendText = (segment: string): void => {
        if (segment) {
            container.appendChild(document.createTextNode(segment.replace(/ /g, '\u00a0')));
        }
    };
    const words = filter.split(' ').filter(Boolean);
    if (words.length === 0) {
        appendText(text);
        return;
    }
    const regex = new RegExp(words.map(escapeForRegExp).join('|'), 'gi');
    let lastIndex = 0;
    for (const match of text.matchAll(regex)) {
        appendText(text.slice(lastIndex, match.index));
        const emphasis = document.createElement('em');
        emphasis.textContent = match[0];
        container.appendChild(emphasis);
        lastIndex = match.index + match[0].length;
    }
    appendText(text.slice(lastIndex));
}

function escapeForRegExp(value: string): string {
    return value.replace(/[.?*+^$[\]\\(){}|-]/g, '\\$&');
}

export function isMouseEvent(object: unknown): object is MouseEvent {
    return AnyObject.is(object) && hasNumberProp(object, 'pageX') && hasNumberProp(object, 'pageY');
}
