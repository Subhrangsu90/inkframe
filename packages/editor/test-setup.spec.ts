describe('the test setup', () => {
  it('uses a fake clock while jsdom wants to draw', () => {
    vi.useFakeTimers();
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    button.remove();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
  });

  it('still draws frames after that', async () => {
    expect(vi.isFakeTimers()).toBe(false);
    await new Promise((done) => requestAnimationFrame(done));
  });
});
