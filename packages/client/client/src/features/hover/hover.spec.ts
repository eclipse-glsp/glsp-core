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
import { GPreRenderedElementSchema } from '@eclipse-glsp/sprotty';
import { expect, it } from 'vitest';
import { GIssueMarker } from '../validation/issue-marker';
import { GlspHoverMouseListener } from './hover';

class TestHoverMouseListener extends GlspHoverMouseListener {
    popupCode(marker: GIssueMarker): string {
        return (this.createMarkerIssuePopup(marker) as GPreRenderedElementSchema).code;
    }
}

it('renders issue marker messages as text in the popup', () => {
    const marker = new GIssueMarker();
    const message = '<b>bold</b> & "quoted"';
    marker.issues = [
        { severity: 'error', message },
        { severity: 'warning', message: 'second' }
    ];

    // Parse like sprotty's pre-rendered view, which reads the popup code as XML.
    const popup = new DOMParser().parseFromString(new TestHoverMouseListener().popupCode(marker), 'application/xml');

    expect(popup.querySelector('parsererror')).toBeNull();
    expect([...popup.querySelectorAll('*')].map(element => element.tagName.toLowerCase())).toEqual(['div', 'div', 'ul', 'li', 'li']);
    expect([...popup.querySelectorAll('li')].map(item => item.textContent)).toEqual([`ERROR: ${message}`, 'WARNING: second']);
});
