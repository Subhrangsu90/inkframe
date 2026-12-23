import { TestBed } from '@angular/core/testing';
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
});
