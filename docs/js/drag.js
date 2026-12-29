// Hold a picture in a list, then drag it to another place. The arrow buttons do the same job.
export function dragToMove(list, onMove) {
  let start = null, timer = 0, moving = null;
  const cancel = () => { clearTimeout(timer); timer = 0; start = null; };
  const target = row => {
    if (row === moving.target) return;
    moving.target?.classList.remove('target');
    moving.target = row; row.classList.add('target');
  };
  function follow() {
    if (!moving) return;
    const { x, y, ghost } = moving;
    ghost.style.transform = `translate(${x - 70}px, ${y - 90}px)`;
    // Near the top or bottom, the page scrolls by itself.
    if (y < 110) scrollBy(0, -12); else if (y > innerHeight - 160) scrollBy(0, 12);
    const row = document.elementFromPoint(x, y)?.closest('li');
    if (row?.parentNode === list) target(row);
    requestAnimationFrame(follow);
  }
  function begin() {
    const { row, picture, x, y } = start, ghost = picture.cloneNode();
    ghost.className = 'ghost';
    document.body.append(ghost);
    row.classList.add('lifted');
    moving = { row, ghost, x, y, target: null };
    cancel(); follow();
  }
  function finish(drop) {
    cancel();
    if (!moving) return;
    const { row, ghost, target: place } = moving, rows = [...list.children];
    moving = null;
    ghost.remove(); row.classList.remove('lifted'); place?.classList.remove('target');
    if (drop && place && place !== row) onMove(rows.indexOf(row), rows.indexOf(place));
  }
  list.addEventListener('touchstart', event => {
    if (event.touches.length > 1) { finish(false); return; }
    const picture = event.target.closest('img'), row = picture?.closest('li');
    if (!row) return;
    const { clientX: x, clientY: y } = event.touches[0];
    start = { row, picture, x, y };
    timer = setTimeout(begin, 300);
  }, { passive: true });
  list.addEventListener('touchmove', event => {
    const { clientX: x, clientY: y } = event.touches[0];
    if (moving) { event.preventDefault(); moving.x = x; moving.y = y; }
    else if (start && Math.hypot(x - start.x, y - start.y) > 10) cancel();   // she is scrolling
  }, { passive: false });
  list.addEventListener('touchend', () => finish(true));
  list.addEventListener('touchcancel', () => finish(false));
}
