import { isolateHistory, redo, undo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { StateField, type Range } from '@codemirror/state';
import { searchPanelOpen } from '@codemirror/search';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { t } from '../lib/i18n';

function splitRow(line: string): string[] {
    const cells = [''];
    for (const [part] of line.trim().matchAll(/\\.|[^|\\]+|[|\\]/g)) {
        if (part === '|') cells.push('');
        else cells[cells.length - 1] += part;
    }
    if (cells[0] === '') cells.shift();
    if (cells.at(-1) === '') cells.pop();
    return cells.map((cell) => cell.trim());
}

const mounted = new WeakMap<HTMLElement, EditableTable>();

function widthHandle(label: string, className: string, begin: () => (delta: number) => void): HTMLButtonElement {
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = className;
    handle.title = label;
    handle.setAttribute('aria-label', label);
    let drag: { id: number; start: number; resize: (delta: number) => void } | undefined;
    handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, start: event.clientX, resize: begin() };
    });
    handle.addEventListener('pointermove', (event) => {
        if (drag?.id === event.pointerId) drag.resize(event.clientX - drag.start);
    });
    handle.addEventListener('lostpointercapture', () => { drag = undefined; });
    handle.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        begin()(event.key === 'ArrowLeft' ? -12 : 12);
    });
    return handle;
}

class EditableTable extends WidgetType {
    readonly alignment: string[];
    readonly rows: string[][];

    constructor(readonly from: number, readonly to: number, source: string) {
        super();
        const [header = [], alignment = [], ...body] = source.split('\n').map(splitRow);
        this.alignment = alignment;
        this.rows = [header, ...body].map((row) => Array.from({ length: header.length }, (_, column) => row[column] ?? ''));
    }

    toDOM(view: EditorView): HTMLElement {
        const host = document.createElement('div');
        host.className = 'cm-editable-table';
        mounted.set(host, this);
        const table = document.createElement('table');
        const columnGroup = document.createElement('colgroup');
        const columns = this.alignment.map(() => columnGroup.appendChild(document.createElement('col')));
        table.append(columnGroup);
        const header = table.createTHead();
        const body = table.createTBody();
        const minimumColumnWidth = 72;
        const currentWidths = () => Array.from(header.rows[0]!.cells, (cell) => cell.getBoundingClientRect().width);
        const setWidths = (widths: number[]) => {
            table.classList.add('cm-table-sized');
            columns.forEach((column, index) => { column.style.width = `${widths[index]}px`; });
            table.style.width = `${widths.reduce((sum, width) => sum + width, 0)}px`;
        };
        this.rows.forEach((row, rowIndex) => {
            const tableRow = (rowIndex === 0 ? header : body).insertRow();
            row.forEach((value, column) => {
                const cell = document.createElement(rowIndex === 0 ? 'th' : 'td');
                const input = document.createElement('input');
                input.type = 'text';
                input.value = value;
                input.setAttribute('aria-label', t('editor.table_cell_value0_value1', { value0: rowIndex + 1, value1: column + 1 }));
                input.addEventListener('input', () => {
                    const current = mounted.get(host);
                    if (!current) return;
                    const rows = current.rows.map((cells, index) => index === rowIndex
                        ? cells.map((text, col) => col === column ? input.value.trim().replace(/\\.|\|/g, (part) => part === '|' ? '\\|' : part) : text)
                        : cells);
                    current.commit(view, rows, current.alignment);
                });
                input.addEventListener('blur', () => {
                    const current = mounted.get(host);
                    if (current) input.value = current.rows[rowIndex]?.[column] ?? '';
                });
                input.addEventListener('keydown', (event) => {
                    if (event.isComposing) return;
                    if (event.shiftKey && event.key === 'F10') {
                        event.preventDefault();
                        const rect = cell.getBoundingClientRect();
                        openActions(rowIndex, column, rect.left, rect.bottom);
                    }
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        const next = table.rows[rowIndex + (event.shiftKey ? -1 : 1)]?.cells[column]?.querySelector('input');
                        next?.focus();
                    }
                    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
                        event.preventDefault();
                        const command = event.shiftKey || event.key.toLowerCase() === 'y' ? redo : undo;
                        if (command(view)) input.value = mounted.get(host)?.rows[rowIndex]?.[column] ?? input.value;
                    }
                });
                const handle = document.createElement('button');
                handle.type = 'button';
                handle.tabIndex = -1;
                handle.className = 'cm-table-cell-actions';
                handle.textContent = '⋯';
                handle.setAttribute('aria-label', t('editor.table_cell_actions'));
                handle.setAttribute('aria-haspopup', 'dialog');
                handle.addEventListener('click', () => {
                    const rect = handle.getBoundingClientRect();
                    openActions(rowIndex, column, rect.left, rect.bottom);
                });
                cell.addEventListener('contextmenu', (event) => {
                    event.preventDefault();
                    openActions(rowIndex, column, event.clientX, event.clientY);
                });
                cell.append(input);
                cell.append(handle);
                if (rowIndex === 0) {
                    cell.append(widthHandle(t('editor.table_resize_column'), 'cm-table-column-resize', () => {
                        const widths = currentWidths();
                        return (delta) => setWidths(widths.map((width, index) => index === column ? Math.max(minimumColumnWidth, width + delta) : width));
                    }));
                }
                tableRow.append(cell);
            });
        });
        const actions = document.createElement('div');
        actions.className = 'cm-table-actions';
        actions.setAttribute('popover', 'auto');
        actions.setAttribute('role', 'dialog');
        actions.setAttribute('aria-label', t('editor.table_cell_actions'));
        function openActions(row: number, column: number, x: number, y: number) {
            const current = mounted.get(host);
            if (!current) return;
            const splice = <T,>(items: T[], index: number, count: number, ...added: T[]): T[] =>
                [...items.slice(0, index), ...added, ...items.slice(index + count)];
            const insertRow = (index: number) => current.commit(view, splice(current.rows, index, 0, current.alignment.map(() => '')), current.alignment);
            const changeColumn = (index: number, remove: boolean) => {
                const count = remove ? 1 : 0;
                const rows = current.rows.map((cells) => splice(cells, index, count, ...(remove ? [] : [''])));
                current.commit(view, rows, splice(current.alignment, index, count, ...(remove ? [] : ['---'])));
            };
            const options = [
                ['editor.table_insert_above', () => insertRow(row), row === 0],
                ['editor.table_insert_below', () => insertRow(row + 1), false],
                ['editor.table_insert_left', () => changeColumn(column, false), false],
                ['editor.table_insert_right', () => changeColumn(column + 1, false), false],
                ['editor.table_remove_row', () => current.commit(view, splice(current.rows, row, 1), current.alignment), row === 0],
                ['editor.table_remove_column', () => changeColumn(column, true), current.alignment.length <= 1],
            ] as const;
            actions.replaceChildren(...options.map(([label, apply, disabled], index) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = t(label);
                button.disabled = disabled;
                if (index >= 4) button.dataset.danger = 'true';
                button.addEventListener('click', () => {
                    actions.hidePopover();
                    if (mounted.get(host) === current) apply();
                });
                return button;
            }));
            if (!actions.matches(':popover-open')) actions.showPopover();
            const { width, height } = actions.getBoundingClientRect();
            actions.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
            actions.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
            actions.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
        }
        const frame = document.createElement('div');
        frame.className = 'cm-table-frame';
        const resize = widthHandle(t('editor.table_resize_width'), 'cm-table-width-resize', () => {
            const widths = currentWidths();
            const width = widths.reduce((sum, value) => sum + value, 0);
            return (delta) => {
                const scale = Math.max(width + delta, minimumColumnWidth * widths.length) / Math.max(width, 1);
                setWidths(widths.map((value) => Math.max(minimumColumnWidth, value * scale)));
            };
        });
        frame.append(table, resize);
        host.append(frame, actions);
        return host;
    }

    updateDOM(host: HTMLElement): boolean {
        const previous = mounted.get(host);
        if (previous?.rows.length !== this.rows.length || previous.alignment.length !== this.alignment.length) return false;
        mounted.set(host, this);
        const inputs = host.querySelectorAll('input');
        this.rows.flat().forEach((value, index) => {
            const input = inputs[index];
            if (input && input !== document.activeElement) input.value = value;
        });
        return true;
    }

    ignoreEvent() { return true; }

    private commit(view: EditorView, rows: string[][], alignment: string[]) {
        const source = [rows[0]!, alignment, ...rows.slice(1)].map((row) => `| ${row.join(' | ')} |`).join('\n');
        if (source === view.state.sliceDoc(this.from, this.to)) return;
        const resized = rows.length !== this.rows.length || alignment.length !== this.alignment.length;
        view.dispatch({
            changes: { from: this.from, to: this.to, insert: source },
            annotations: resized ? isolateHistory.of('full') : undefined,
            userEvent: 'input',
        });
    }
}

function tableDecorations(state: Parameters<typeof syntaxTree>[0]): DecorationSet {
    if (searchPanelOpen(state)) return Decoration.none;
    const ranges: Range<Decoration>[] = [];
    syntaxTree(state).iterate({ enter(node) {
        if (node.name !== 'Table' || node.node.parent?.name !== 'Document') return;
        const { from, to } = node;
        const widget = new EditableTable(from, to, state.sliceDoc(from, to));
        if (widget.alignment.length === widget.rows[0]?.length && widget.alignment.length > 0) {
            ranges.push(Decoration.replace({ block: true, widget }).range(from, to));
        }
        return false;
    } });
    return Decoration.set(ranges);
}

export const editableTables = StateField.define<DecorationSet>({
    create: tableDecorations,
    update(value, transaction) {
        return transaction.docChanged || searchPanelOpen(transaction.startState) !== searchPanelOpen(transaction.state)
            || syntaxTree(transaction.startState) !== syntaxTree(transaction.state) ? tableDecorations(transaction.state) : value;
    },
    provide: (field) => EditorView.decorations.from(field),
});
