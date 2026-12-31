import type { Editor } from '@tiptap/core';
import { Camera, ImagePlus, Paperclip } from 'lucide-react';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { insertFiles, pickFiles, type PickOptions } from '../insertFiles';

/** Visible entry points under the page body; the slash menu, drop and paste do the same. */
export function AttachBar({ editor, pageId }: { editor: Editor; pageId: string }) {
  const t = useT();
  const add = (options: PickOptions): void => {
    pickFiles(options, (files) => void insertFiles(editor, files, pageId, 'end'));
  };
  return (
    <div className="dc-attach-bar" role="group" aria-label={t('ed.attach.label')} data-print-hide>
      <Button variant="ghost" size="sm" onClick={() => add({})}>
        <Paperclip size={14} aria-hidden="true" />
        {t('ed.attach.file')}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => add({ accept: 'image/*' })}>
        <ImagePlus size={14} aria-hidden="true" />
        {t('ed.attach.image')}
      </Button>
      <span className="dc-attach-camera">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => add({ accept: 'image/*', capture: 'environment' })}
        >
          <Camera size={14} aria-hidden="true" />
          {t('ed.attach.camera')}
        </Button>
      </span>
    </div>
  );
}
