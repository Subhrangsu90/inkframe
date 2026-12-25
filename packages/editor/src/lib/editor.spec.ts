import { TestBed } from '@angular/core/testing';
import { createExtension, DEFAULT_EXTENSIONS } from '@inkframe-ui/editor/core';
import type { Command } from 'prosemirror-state';
import { Editor } from './editor';

describe('Editor', () => {
  async function render() {
    const fixture = TestBed.createComponent(Editor);
    fixture.componentRef.setInput('label', 'Letter');
    await fixture.whenStable();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('shows an editable text area with one empty paragraph', async () => {
    const { host } = await render();
    const area = host.querySelector('[role="textbox"]');
    expect(area?.getAttribute('contenteditable')).toBe('true');
    expect(area?.getAttribute('aria-multiline')).toBe('true');
    expect(area?.getAttribute('aria-label')).toBe('Letter');
    expect(area?.querySelectorAll('p').length).toBe(1);
  });

  it('can be made read-only and editable again', async () => {
    const { fixture, host } = await render();
    const area = host.querySelector('[role="textbox"]');
    fixture.componentRef.setInput('readOnly', true);
    await fixture.whenStable();
    expect(area?.getAttribute('contenteditable')).toBe('false');
    expect(area?.getAttribute('aria-readonly')).toBe('true');
    fixture.componentRef.setInput('readOnly', false);
    await fixture.whenStable();
    expect(area?.getAttribute('contenteditable')).toBe('true');
  });

  it('removes the ProseMirror view when it is destroyed', async () => {
    const { fixture, host } = await render();
    fixture.destroy();
    expect(host.querySelector('.ProseMirror')).toBeNull();
  });

  describe('service', () => {
    const write =
      (text: string): Command =>
      (state, dispatch) => {
        if (state.doc.textContent === text) return false;
        dispatch?.(state.tr.insertText(text, 1));
        return true;
      };

    it('reads the editor and sends it commands', async () => {
      const { fixture, host } = await render();
      const { service } = fixture.componentInstance;
      expect(service.can(write('Hi'))).toBe(true);
      expect(service.run(write('Hi'))).toBe(true);
      expect(host.textContent).toBe('Hi');
      expect(service.state()?.doc.textContent).toBe('Hi');
      expect(service.can(write('Hi'))).toBe(false);
    });

    it('knows which extensions are at work, also after the list changes', async () => {
      const { fixture } = await render();
      const { service } = fixture.componentInstance;
      expect(service.extensions()).toEqual(DEFAULT_EXTENSIONS);
      const other = createExtension({ name: 'other', replaces: ['history'] });
      fixture.componentRef.setInput('extensions', [...DEFAULT_EXTENSIONS, other]);
      await fixture.whenStable();
      expect(service.extensions()).toEqual([...DEFAULT_EXTENSIONS.slice(1), other]);
      fixture.destroy();
      expect(service.extensions()).toEqual([]);
    });

    it('changes nothing while the editor is read-only', async () => {
      const { fixture } = await render();
      const { service } = fixture.componentInstance;
      fixture.componentRef.setInput('readOnly', true);
      await fixture.whenStable();
      expect(service.can(write('Hi'))).toBe(false);
      expect(service.run(write('Hi'))).toBe(false);
      expect(service.state()?.doc.textContent).toBe('');
    });

    it('belongs to one editor, and is empty after that editor is gone', async () => {
      const a = await render();
      const b = await render();
      a.fixture.componentInstance.service.run(write('Hi'));
      expect(b.fixture.componentInstance.service.state()?.doc.textContent).toBe('');
      const { service } = a.fixture.componentInstance;
      a.fixture.destroy();
      expect(service.state()).toBeNull();
      expect(service.run(write('Hi'))).toBe(false);
    });
  });

  describe('extensions', () => {
    const star = createExtension({ name: 'star', marks: { star: { toDOM: () => ['b', 0] } } });
    const writeStarred: Command = (state, dispatch) => {
      dispatch?.(state.tr.insert(1, state.schema.text('Hi', [state.schema.mark('star')])));
      return true;
    };

    it('can change while the editor is open', async () => {
      const { fixture, host } = await render();
      fixture.componentRef.setInput('extensions', [...DEFAULT_EXTENSIONS, star]);
      await fixture.whenStable();
      fixture.componentInstance.service.run(writeStarred);
      expect(host.querySelector('b')?.textContent).toBe('Hi');
    });

    it('stay when the document still needs one that was removed', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { fixture, host } = await render();
      fixture.componentRef.setInput('extensions', [star]);
      await fixture.whenStable();
      fixture.componentInstance.service.run(writeStarred);
      fixture.componentRef.setInput('extensions', []);
      await fixture.whenStable();
      expect(host.querySelector('b')?.textContent).toBe('Hi');
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    });
  });
});
