import { NgTemplateOutlet } from '@angular/common';
import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import type { EditorService } from '@nib0-ui/editor/core';
import { BUTTON_STYLES } from './button-styles';
import { Popup } from './popup';

let panels = 0;

/**
 * Holds the tools that don't fit in the bar. It stays open while its tools are used, and
 * closes on Esc, on a press or the focus elsewhere, and when the person goes on typing.
 */
@Component({
  selector: 'nib-toolbar-more',
  imports: [NgTemplateOutlet],
  template: `
    <button
      #trigger
      type="button"
      title="More tools"
      aria-label="More tools"
      [tabIndex]="tabStop() ? 0 : -1"
      [attr.aria-expanded]="popup.place() !== null"
      [attr.aria-controls]="popup.place() ? id : null"
      (mousedown)="$event.preventDefault()"
      (click)="toggle($event)"
      (keydown.arrowDown)="open($event)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
    </button>
    @if (popup.place(); as place) {
      <div
        #panel
        class="panel"
        role="group"
        aria-label="More tools"
        [id]="id"
        [style.top.px]="place.top"
        [style.max-height.px]="place.height"
      >
        <ng-container [ngTemplateOutlet]="tools()" />
      </div>
    }
  `,
  styles: [
    BUTTON_STYLES,
    `
      :host {
        display: flex;
        flex: none;
      }
      path {
        stroke-width: 2.5;
      }
      .panel {
        position: fixed;
        z-index: var(--nib-layer-menu);
        right: var(--nib-space-2);
        display: flex;
        box-sizing: border-box;
        flex-wrap: wrap;
        align-items: center;
        gap: 2px;
        max-width: min(400px, 100vw - 2 * var(--nib-space-2));
        padding: var(--nib-space-1);
        overflow-y: auto;
        border: 1px solid var(--nib-line);
        border-radius: var(--nib-radius-surface);
        background: var(--nib-page);
        box-shadow: var(--nib-shadow-menu);
      }
    `,
  ],
  host: { '(document:focusin)': 'moved($event)' },
})
export class MoreTools {
  readonly tools = input.required<TemplateRef<unknown>>();
  readonly service = input<EditorService | null | undefined>();
  /** Whether Tab stops here. The toolbar is one Tab stop. */
  readonly tabStop = input(false);

  protected readonly id = `nib-toolbar-more-${++panels}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly app = inject(ApplicationRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  protected readonly popup = new Popup(this.host);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.popup.close());
  }

  protected toggle(event: MouseEvent): void {
    if (this.popup.place()) this.popup.close();
    // A click with the mouse has a count, a key press has none.
    else this.open(event.detail === 0 ? event : undefined);
  }

  /** With the keyboard the focus goes to the first tool. */
  protected open(byKey?: Event): void {
    byKey?.preventDefault();
    if (!this.popup.place()) {
      this.popup.open(this.trigger().nativeElement, 0, (event) => this.press(event));
    }
    if (!byKey) return;
    // At once, or a quick next key would still go to this button.
    this.app.tick();
    this.panel()?.nativeElement.querySelector<HTMLElement>('button, input')?.focus();
  }

  /** Closes when the focus goes to a field or another page part, but not to the text. */
  protected moved({ target }: Event): void {
    const isText = this.service()?.view()?.dom === target;
    if (this.popup.place() && !isText && !this.host.contains(target as Node)) this.popup.close();
  }

  private press(event: KeyboardEvent): void {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    const isInside = this.host.contains(event.target as Node);
    if (event.key === 'Escape') {
      // A list that is open in here closes first.
      if (this.panel()?.nativeElement.querySelector('[aria-expanded="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (isInside) this.trigger().nativeElement.focus();
    } else if (isInside && event.key !== 'Tab') {
      return;
    }
    this.popup.close();
  }
}
