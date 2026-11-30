// D-320: a chip has Copy and Put in terminal where the play screen allows them (Easy, Medium, the drill), and is its
// text only on Insanity or with no play screen around it.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DIAL } from '../shared/dial';
import { Chip, CommandText, CommandsContext } from './Chip';

const render = (buttons: boolean | null, node: React.ReactNode) =>
  renderToStaticMarkup(buttons === null ? <>{node}</> : <CommandsContext.Provider value={{ buttons, put: () => {} }}>{node}</CommandsContext.Provider>);

describe('Chip (D-320)', () => {
  it('Easy and Medium: Copy and Put in terminal; Insanity: the text only', () => {
    expect(DIAL.easy.commandButtons && DIAL.medium.commandButtons).toBe(true);
    expect(DIAL.hard.commandButtons).toBe(false);
    const on = render(true, <Chip cmd="help" />);
    expect(on).toContain('>Copy<');
    expect(on).toContain('>Put in terminal<');
    expect(on).toContain('>help<');
    const off = render(DIAL.hard.commandButtons, <Chip cmd="help" />);
    expect(off).not.toContain('<button');
    expect(off).toContain('>help<');
    expect(render(null, <Chip cmd="help" />)).not.toContain('<button');
  });

  it('CommandText chips the commands of a text and fills the drill suspect', () => {
    const html = render(true, <CommandText text="type `flag <ip>` or read `/var/log`" fill={{ ip: '198.51.100.7' }} />);
    expect(html).toContain('flag 198.51.100.7');
    expect(html.match(/Put in terminal/g)).toHaveLength(1);
    expect(html).toContain('<code>/var/log</code>');
  });
});
