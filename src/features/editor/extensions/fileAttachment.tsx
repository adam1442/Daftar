import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Share2,
  SquareArrowOutUpRight,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { canOpenExternally, fileKind, previewKind, type FileKind } from '@/core/io/fileTypes';
import { formatDigits } from '@/core/lib/date';
import type { Asset } from '@/core/model/types';
import { assetRepo } from '@/core/repo/assetRepo';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { platform } from '@/platform';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { IconButton } from '@/ui/IconButton';
import { insertFiles, pickFiles } from '../insertFiles';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fileAttachment: {
      /** Opens the file picker (any type) and inserts the chosen files. */
      pickAttachment: () => ReturnType;
    };
  }
}

const ICONS: Record<FileKind, typeof File> = {
  image: FileImage,
  audio: FileAudio,
  video: FileVideo,
  pdf: FileText,
  archive: FileArchive,
  sheet: FileSpreadsheet,
  text: FileText,
  other: File,
};

export function sizeParts(bytes: number): { value: string; unit: MessageKey } {
  if (bytes < 1024) return { value: String(bytes), unit: 'ed.file.unit.b' };
  if (bytes < 1024 * 1024) {
    return { value: String(Math.round(bytes / 1024)), unit: 'ed.file.unit.kb' };
  }
  return { value: (bytes / (1024 * 1024)).toFixed(1), unit: 'ed.file.unit.mb' };
}

function AttachmentView({ node, selected, editor, deleteNode }: NodeViewProps) {
  const t = useT();
  const digits = useSettingsStore((s) => s.digits);
  const assetId = typeof node.attrs['assetId'] === 'string' ? node.attrs['assetId'] : null;
  const name = typeof node.attrs['name'] === 'string' ? node.attrs['name'] : 'file';
  const size = typeof node.attrs['size'] === 'number' ? node.attrs['size'] : 0;
  const mime = typeof node.attrs['mime'] === 'string' ? node.attrs['mime'] : '';

  // `undefined` while loading, `null` when the blob is gone.
  const [asset, setAsset] = useState<Asset | null | undefined>(undefined);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [editable, setEditable] = useState(editor.isEditable);

  useEffect(() => {
    let alive = true;
    void (assetId ? assetRepo.get(assetId) : Promise.resolve(undefined))
      .then((found) => alive && setAsset(found ?? null))
      .catch(() => alive && setAsset(null));
    return () => {
      alive = false;
    };
  }, [assetId]);

  useEffect(() => {
    const sync = (): void => setEditable(editor.isEditable);
    editor.on('update', sync);
    return () => {
      editor.off('update', sync);
    };
  }, [editor]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  // Decided by the stored blob's type, never by document attributes (which a paste can forge).
  const preview = asset ? previewKind(asset.type) : null;
  const Icon = ICONS[fileKind(mime, name)];
  const { value, unit } = sizeParts(size);

  const save = async (found: Asset): Promise<void> => {
    try {
      await platform.saveFile(name, found.blob);
    } catch {
      useUiStore.getState().pushToast({ key: 'data.exportFailed', tone: 'danger' });
    }
  };

  const handOver = async (task: Promise<void>): Promise<void> => {
    try {
      await task;
    } catch {
      useUiStore.getState().pushToast({ key: 'ed.file.handOverFailed', tone: 'danger' });
    }
  };

  const togglePreview = (found: Asset): void => {
    setPreviewUrl(
      previewUrl ? null : URL.createObjectURL(new Blob([found.blob], { type: found.type })),
    );
  };

  return (
    <NodeViewWrapper className="dc-file" data-selected={selected ? 'true' : undefined}>
      <div contentEditable={false} role="group" aria-label={t('ed.file.card', { name })}>
        <div className="dc-file-card">
          <Icon size={22} aria-hidden="true" className="dc-file-icon" />
          <div className="dc-file-info">
            <span className="dc-file-name" dir="auto">
              {name}
            </span>
            <span className="dc-file-size">
              {asset === null ? t('ed.file.missing') : `${formatDigits(value, digits)} ${t(unit)}`}
            </span>
          </div>
          <div className="dc-file-actions">
            {asset && (preview === 'audio' || preview === 'video') ? (
              <IconButton
                label={t(previewUrl ? 'ed.file.hidePreview' : 'ed.file.preview')}
                size="sm"
                onClick={() => togglePreview(asset)}
              >
                {previewUrl ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
              </IconButton>
            ) : null}
            {asset && preview === 'pdf' && platform.canOpenDocuments ? (
              <IconButton
                label={t('ed.file.open')}
                size="sm"
                onClick={() => void handOver(platform.openDocument(asset.blob))}
              >
                <ExternalLink size={15} aria-hidden="true" />
              </IconButton>
            ) : null}
            {asset &&
            preview !== 'pdf' &&
            platform.canOpenFiles &&
            canOpenExternally(asset.type, name) ? (
              <IconButton
                label={t('ed.file.open')}
                size="sm"
                onClick={() => void handOver(platform.openFile(name, asset.blob))}
              >
                <SquareArrowOutUpRight size={15} aria-hidden="true" />
              </IconButton>
            ) : null}
            {asset && platform.canShareFiles ? (
              <IconButton
                label={t('ed.file.share')}
                size="sm"
                onClick={() => void handOver(platform.shareFile(name, asset.blob))}
              >
                <Share2 size={15} aria-hidden="true" />
              </IconButton>
            ) : null}
            {asset ? (
              <IconButton label={t('ed.file.save')} size="sm" onClick={() => void save(asset)}>
                <Download size={15} aria-hidden="true" />
              </IconButton>
            ) : null}
            {editable ? (
              <IconButton label={t('ed.file.delete')} size="sm" onClick={() => deleteNode()}>
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>
        </div>
        {previewUrl && preview === 'audio' ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption -- user files have no captions
          <audio className="dc-file-media" controls src={previewUrl} />
        ) : null}
        {previewUrl && preview === 'video' ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption -- user files have no captions
          <video className="dc-file-media" controls playsInline src={previewUrl} />
        ) : null}
      </div>
    </NodeViewWrapper>
  );
}

const dataAttr = (key: string, attr: string, fallback: string | number | null) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const raw = el.getAttribute(attr);
    if (raw === null) return fallback;
    return typeof fallback === 'number' ? Number(raw) || 0 : raw;
  },
  renderHTML: (attrs: Record<string, unknown>) =>
    attrs[key] === null ? {} : { [attr]: String(attrs[key]) },
});

/** Any non-image file. The blob lives in the `assets` table; nothing in it is ever rendered as markup. */
export const FileAttachment = Node.create<{ getPageId: () => string }>({
  name: 'fileAttachment',
  group: 'block',
  atom: true,
  draggable: false,
  selectable: true,

  addOptions() {
    return { getPageId: () => '' };
  },

  addAttributes() {
    return {
      assetId: dataAttr('assetId', 'data-asset-id', null),
      name: dataAttr('name', 'data-name', 'file'),
      size: dataAttr('size', 'data-size', 0),
      mime: dataAttr('mime', 'data-mime', 'application/octet-stream'),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="file-attachment"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'file-attachment' }),
      String(node.attrs['name']),
    ];
  },

  renderText({ node }) {
    return String(node.attrs['name']);
  },

  addCommands() {
    return {
      pickAttachment:
        () =>
        ({ editor }) => {
          pickFiles({}, (files) => {
            void insertFiles(editor as Editor, files, this.options.getPageId());
          });
          return true;
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(AttachmentView);
  },
});
