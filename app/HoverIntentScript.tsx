/**
 * Holds hover effects back until the pointer has really moved.
 *
 * A pointer resting over the page as it loads is not a reader pointing at anything, but `:hover`
 * cannot tell: whatever happens to be under it — a pile of prints, say — fans out on the first
 * paint. So `<html>` starts with `hover-cold`, rules that are a response to being pointed at are
 * written `:root:not(.hover-cold) …`, and the class goes on the first move of more than 12px or the
 * first press. Taken from ja.mt, which does exactly this.
 *
 * Inline and blocking in `<head>`, like `ThemeScript`, because it has to be on `<html>` before the
 * first paint for the first paint to be cold. It writes an attribute React did not render, which is
 * why `<html>` carries `suppressHydrationWarning` — see the note there.
 */
const HoverIntentScript: React.FC = () => (
  <script
    // A constant written here, not interpolated from anything.
    dangerouslySetInnerHTML={{
      __html:
        '(function(){var d=document.documentElement,x=-1,y=-1;d.classList.add("hover-cold");' +
        'function arm(){d.classList.remove("hover-cold");removeEventListener("pointermove",move,true);removeEventListener("pointerdown",arm,true)}' +
        'function move(e){if(e.pointerType!=="mouse")return;if(x<0){x=e.clientX;y=e.clientY;return}' +
        'if(Math.abs(e.clientX-x)+Math.abs(e.clientY-y)>12)arm()}' +
        'addEventListener("pointermove",move,true);addEventListener("pointerdown",arm,true)})()',
    }}
  />
);

export default HoverIntentScript;
