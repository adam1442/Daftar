import * as Radix from '@radix-ui/react-dialog';
import { Download, Share2, X } from 'lucide-react';
import { assetRepo } from '@/core/repo/assetRepo';
import { useT } from '@/i18n/useT';
import { platform } from '@/platform';
import { useUiStore } from '@/store/uiStore';
import { IconButton } from '@/ui/IconButton';
import { InertApp } from '@/ui/InertApp';

/** Full-screen view of an image block. Download is offered for stored images only. */
export function ImageLightbox({
  url,
  alt,
  assetId,
  onClose,
}: {
  url: string;
  alt: string;
  assetId: string | null;
  onClose: () => void;
}) {
  const t = useT();
  const download = async (id: string): Promise<void> => {
    try {
      const asset = await assetRepo.get(id);
      if (!asset) throw new Error('missing');
      await platform.saveFile(asset.name || 'image', asset.blob);
    } catch {
      useUiStore.getState().pushToast({ key: 'data.exportFailed', tone: 'danger' });
    }
  };
  const share = async (id: string): Promise<void> => {
    try {
      const asset = await assetRepo.get(id);
      if (!asset) throw new Error('missing');
      await platform.shareFile(asset.name || 'image', asset.blob);
    } catch {
      useUiStore.getState().pushToast({ key: 'ed.file.handOverFailed', tone: 'danger' });
    }
  };
  return (
    <Radix.Root open onOpenChange={(open) => !open && onClose()}>
      <Radix.Portal>
        <Radix.Overlay className="dc-lightbox-overlay" />
        <Radix.Content className="dc-lightbox">
          <Radix.Title className="sr-only">{t('ed.image.viewer')}</Radix.Title>
          <Radix.Description className="sr-only">{alt || t('ed.image.viewer')}</Radix.Description>
          <div className="dc-lightbox-bar">
            {assetId ? (
              <IconButton label={t('ed.image.download')} onClick={() => void download(assetId)}>
                <Download size={18} aria-hidden="true" />
              </IconButton>
            ) : null}
            {assetId && platform.canShareFiles ? (
              <IconButton label={t('ed.file.share')} onClick={() => void share(assetId)}>
                <Share2 size={18} aria-hidden="true" />
              </IconButton>
            ) : null}
            <Radix.Close asChild>
              <IconButton label={t('common.close')} tooltip={false}>
                <X size={18} aria-hidden="true" />
              </IconButton>
            </Radix.Close>
          </div>
          <img src={url} alt={alt} />
          <InertApp />
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
