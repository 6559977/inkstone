import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { expect, it } from 'vitest';
import { pasteExtension } from './paste';
import { renderMarkdown } from '../lib/markdown/renderer';

it('turns a direct image URL into an inline image while leaving ordinary links alone', () => {
    const view = new EditorView({
        parent: document.body,
        state: EditorState.create({ extensions: [pasteExtension({ uploadFile: async () => null })] }),
    });
    function paste(text: string) {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
            value: { files: [], types: ['text/plain'], getData: (type: string) => type === 'text/plain' ? text : '' },
        });
        view.contentDOM.dispatchEvent(event);
    }
    try {
        paste('https://example.test/photo.png?v=1');
        const markdown = view.state.doc.toString();
        expect(markdown).toBe('![](<https://example.test/photo.png?v=1>)\n\n');
        expect(renderMarkdown(markdown).html).toContain('<img src="https://example.test/photo.png?v=1"');
        paste('https://example.test/article');
        expect(view.state.doc.toString()).toBe(markdown + 'https://example.test/article');
    } finally {
        view.destroy();
        view.dom.remove();
    }
});
