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
import { describe, expect, it } from 'vitest';
import { GLSPAbstractUIExtension } from './ui-extension';
import { GLSPUIExtensionRegistry } from './ui-extension-registry';

interface FakeElement {
    isConnected: boolean;
    firstChild: FakeElement | null;
    inserted: FakeElement[];
    insertBefore(node: FakeElement, child: FakeElement | null): void;
}

function fakeElement(isConnected: boolean): FakeElement {
    return {
        isConnected,
        firstChild: null,
        inserted: [],
        insertBefore(node: FakeElement): void {
            this.inserted.push(node);
            node.isConnected = this.isConnected;
        }
    };
}

class TestExtension extends GLSPAbstractUIExtension {
    parent: FakeElement | null = null;

    id(): string {
        return 'test-extension';
    }
    containerClass(): string {
        return 'test-extension';
    }
    protected initializeContents(): void {}

    setContainer(container: FakeElement): void {
        this.containerElement = container as unknown as HTMLElement;
    }
    protected override getParentContainer(): HTMLElement | null {
        return this.parent as unknown as HTMLElement | null;
    }
}

describe('GLSPAbstractUIExtension', () => {
    describe('reattachContainer', () => {
        it('should put a detached container back into its parent', () => {
            const extension = new TestExtension();
            const container = fakeElement(false);
            extension.setContainer(container);
            extension.parent = fakeElement(true);

            extension.reattachContainer();

            expect(extension.parent.inserted).toEqual([container]);
            expect(container.isConnected).toBe(true);
        });

        it('should leave an attached container where it is', () => {
            const extension = new TestExtension();
            extension.setContainer(fakeElement(true));
            extension.parent = fakeElement(true);

            extension.reattachContainer();

            expect(extension.parent.inserted).toEqual([]);
        });

        it('should not insert into a parent that is not on the page', () => {
            const extension = new TestExtension();
            extension.setContainer(fakeElement(false));
            extension.parent = fakeElement(false);

            extension.reattachContainer();

            expect(extension.parent.inserted).toEqual([]);
        });

        it('should do nothing before the container exists', () => {
            const extension = new TestExtension();
            extension.parent = fakeElement(true);

            extension.reattachContainer();

            expect(extension.parent.inserted).toEqual([]);
        });
    });
});

describe('GLSPUIExtensionRegistry', () => {
    it('should put the containers of registered extensions back after the first render', () => {
        const registry = new GLSPUIExtensionRegistry([]);
        const extension = new TestExtension();
        const container = fakeElement(false);
        extension.setContainer(container);
        extension.parent = fakeElement(true);
        registry.register(extension.id(), extension);

        registry.postModelInitialization();

        expect(extension.parent.inserted).toEqual([container]);
    });
});
