/** A list of choices that floats above the page. The row at the pointer or the keys has the class `at`. */
export const MENU_STYLES = `
  .list {
    position: fixed;
    z-index: var(--nib-layer-menu);
    box-sizing: border-box;
    padding: var(--nib-space-1);
    overflow-y: auto;
    border: 1px solid var(--nib-line);
    border-radius: var(--nib-radius-surface);
    background: var(--nib-page);
    box-shadow: var(--nib-shadow-menu);
    color: var(--nib-text);
    font: var(--text-ui-body);
  }
  [role='option'] {
    display: flex;
    box-sizing: border-box;
    align-items: center;
    min-height: 32px;
    padding: 6px var(--nib-space-2);
    border-radius: var(--nib-radius-control);
    cursor: pointer;
  }
  .at {
    background: var(--nib-hover);
  }
  @media (pointer: coarse), (width < 768px) {
    [role='option'] {
      min-height: var(--nib-size-touch);
    }
  }
`;
