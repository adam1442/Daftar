import type { Editor } from '@tiptap/react';
import {
  Bold,
  Camera,
  ImagePlus,
  Italic,
  Link,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListTodo,
  MoreHorizontal,
  Paperclip,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/i18n/useT';
import { glassClass } from '@/ui/glass';
import { runBlock } from '../commands/blockActions';
import { insertFiles, pickFiles, type PickOptions } from '../insertFiles';

interface Props {
  editor: Editor;
  pageId: string;
  onBlockMenu: () => void;
  onLink: () => void;
}

/** Touch replacement for the hover handle and keyboard shortcuts, docked above the keyboard. */
export function MobileToolbar({ editor, pageId, onBlockMenu, onLink }: Props) {
  const t = useT();
  const [focused, setFocused] = useState(editor.isFocused);

  useEffect(() => {
    const sync = (): void => setFocused(editor.isFocused && editor.isEditable);
    editor.on('focus', sync);
    editor.on('blur', sync);
    return () => {
      editor.off('focus', sync);
      editor.off('blur', sync);
    };
  }, [editor]);

  if (!focused) return null;

  const button = (label: string, icon: ReactNode, run: () => void, active = false) => (
    <button
      type="button"
      className="dc-mobilebar-btn"
      aria-label={label}
      aria-pressed={active || undefined}
      // Keeping focus in the editor keeps the keyboard open.
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {icon}
    </button>
  );
  const add = (options: PickOptions): void => {
    pickFiles(options, (files) => void insertFiles(editor, files, pageId));
  };
  const chain = () => editor.chain().focus();
  const item = editor.isActive('taskItem') ? 'taskItem' : 'listItem';

  return createPortal(
    <div
      className={`dc-mobilebar ${glassClass('strong', 1)}`}
      role="toolbar"
      aria-label={t('ed.mobile.toolbar')}
      data-print-hide
      data-no-swipe
    >
      {button(t('ed.mobile.insert'), <Plus aria-hidden="true" />, () => {
        // Same menu as typing "/": it needs a space before it unless the line is empty.
        const { $from } = editor.state.selection;
        const before = $from.parent.textBetween(0, $from.parentOffset);
        chain()
          .insertContent(before === '' || before.endsWith(' ') ? '/' : ' /')
          .run();
      })}
      {button(t('ed.handle.label'), <MoreHorizontal aria-hidden="true" />, onBlockMenu)}
      {button(t('ed.mobile.bold'), <Bold aria-hidden="true" />, () => chain().toggleBold().run(), editor.isActive('bold'))}
      {button(t('ed.mobile.italic'), <Italic aria-hidden="true" />, () => chain().toggleItalic().run(), editor.isActive('italic'))}
      {button(t('ed.mobile.link'), <Link aria-hidden="true" />, onLink, editor.isActive('link'))}
      {button(t('ed.mobile.todo'), <ListTodo aria-hidden="true" />, () => runBlock(editor, 'taskList'))}
      {button(t('ed.mobile.bullet'), <List aria-hidden="true" />, () => runBlock(editor, 'bulletList'))}
      {button(t('ed.mobile.indent'), <ListIndentIncrease className="flip-rtl" aria-hidden="true" />, () => chain().sinkListItem(item).run())}
      {button(t('ed.mobile.outdent'), <ListIndentDecrease className="flip-rtl" aria-hidden="true" />, () => chain().liftListItem(item).run())}
      {button(t('ed.mobile.undo'), <Undo2 className="flip-rtl" aria-hidden="true" />, () => chain().undo().run())}
      {button(t('ed.mobile.redo'), <Redo2 className="flip-rtl" aria-hidden="true" />, () => chain().redo().run())}
      {button(t('ed.attach.file'), <Paperclip aria-hidden="true" />, () => add({}))}
      {button(t('ed.attach.image'), <ImagePlus aria-hidden="true" />, () => add({ accept: 'image/*' }))}
      {button(t('ed.attach.camera'), <Camera aria-hidden="true" />, () => add({ accept: 'image/*', capture: 'environment' }))}
    </div>,
    // Inside a modal (row peek) the page body does not receive pointer events.
    editor.view.dom.closest<HTMLElement>('[role="dialog"]') ?? document.body,
  );
}
