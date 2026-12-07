import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { history, undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { expect, it } from 'vitest';
import { editableTables } from './editable-table';

it('edits existing tables in place and saves cell and column changes to Markdown', () => {
    const view = new EditorView({
        doc: 'Before\n\n| A | B |\n| --- | :---: |\n| x | y |\n\nAfter',
        extensions: [markdown({ base: markdownLanguage }), history(), editableTables],
        parent: document.body,
    });
    try {
        const host = view.dom.querySelector('.cm-editable-table')!;
        const table = host.querySelector('table')!;
        for (const cell of table.rows[0]!.cells) cell.getBoundingClientRect = () => new DOMRect(0, 0, 100, 30);
        host.querySelector('.cm-table-column-resize')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
        expect(table.querySelector('col')!.style.width).toBe('112px');
        expect(table.style.width).toBe('212px');
        host.querySelector('.cm-table-width-resize')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
        expect(table.style.width).toBe('188px');
        const cell = host.querySelectorAll('input')[2]!;
        cell.focus();
        cell.value = 'one';
        cell.dispatchEvent(new InputEvent('input', { bubbles: true }));
        expect(document.activeElement).toBe(cell);
        cell.value = 'one | two';
        cell.dispatchEvent(new InputEvent('input', { bubbles: true }));
        expect(view.state.doc.toString()).toContain('| one \\| two | y |');
        const menu = host.querySelector<HTMLElement>('[popover]')!;
        menu.showPopover = () => {};
        menu.hidePopover = () => {};
        cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        menu.querySelectorAll('button')[3]!.click();
        expect(view.dom.querySelectorAll('.cm-editable-table input')).toHaveLength(6);
        expect(view.state.doc.toString()).toContain('| --- | --- | :---: |');
        expect(view.state.doc.toString()).toContain('| one \\| two |  | y |');
        expect(view.state.doc.toString()).toMatch(/^Before\n\n[\s\S]+\n\nAfter$/);
        expect(undo(view)).toBe(true);
    } finally {
        view.destroy();
    }
});
