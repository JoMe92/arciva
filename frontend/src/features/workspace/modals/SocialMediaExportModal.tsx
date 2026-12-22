import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DialogHeader from '../../../components/DialogHeader';
import { Photo } from '../types';
import { quickFixStateToPayload, type QuickFixState } from '../quickFixState';
import { renderPhoto } from '../worker/client';
import { SOCIAL_TEMPLATES, calculateCanvasDimensions, renderToCanvas } from '../socialCanvas';

type Props = {
    isOpen: boolean;
    onClose: () => void;
    photo: Photo | null;
    /** The saved adjustments of the photo. */
    adjustments: QuickFixState | null;
};

async function loadPhoto(
    url: string,
    adjustments: QuickFixState | null,
    signal: AbortSignal
): Promise<ImageBitmap> {
    const payload = adjustments && quickFixStateToPayload(adjustments);
    if (payload) return createImageBitmap(await renderPhoto(url, payload, signal));
    const response = await fetch(url, { credentials: 'include', signal });
    if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`);
    return createImageBitmap(await response.blob());
}

export const SocialMediaExportModal = ({ isOpen, onClose, photo, adjustments }: Props) => {
    const [templateId, setTemplateId] = useState(SOCIAL_TEMPLATES[0].id);
    const [bgColor, setBgColor] = useState('#ffffff');
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [imageBitmap, setImageBitmap] = useState<ImageBitmap | null>(null);
    const [failed, setFailed] = useState(false);

    // The preview has up to 2048 px, more than the templates need.
    const sourceUrl = isOpen ? photo?.previewSrc || photo?.thumbSrc || '' : '';

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setImageBitmap(null);
        setFailed(false);
        if (!sourceUrl) return;
        const controller = new AbortController();
        loadPhoto(sourceUrl, adjustments, controller.signal).then(
            (bitmap) => {
                if (!controller.signal.aborted) setImageBitmap(bitmap);
            },
            (error) => {
                if (controller.signal.aborted) return;
                console.error('Failed to load the photo for the social media export', error);
                setFailed(true);
            }
        );
        return () => controller.abort();
    }, [sourceUrl, adjustments]);

    // Draw to canvas
    useEffect(() => {
        if (canvasRef.current && imageBitmap) {
            const template = SOCIAL_TEMPLATES.find(t => t.id === templateId) || SOCIAL_TEMPLATES[0];
            const targetDims = calculateCanvasDimensions(
                { width: imageBitmap.width, height: imageBitmap.height },
                template.ratio
            );

            // We render to the canvas at full resolution?
            // To prevent UI lag with huge images, we might want to scale down for Preview?
            // But for "Export", we want full resolution.
            // Let's render full resolution to the canvas, but style the canvas to fit via CSS.
            renderToCanvas(imageBitmap, canvasRef.current, targetDims, bgColor);
        }
    }, [imageBitmap, templateId, bgColor]);

    const handleExport = () => {
        if (canvasRef.current && photo) {
            // Convert to blob and download
            canvasRef.current.toBlob((blob) => {
                if (blob) {
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    const template = SOCIAL_TEMPLATES.find(t => t.id === templateId);
                    a.href = url;
                    a.download = `${photo.name || 'export'}_${template?.label.replace(/\s+/g, '_')}.jpeg`;
                    a.click();
                    URL.revokeObjectURL(url);
                    // Optional: Close after export?
                    // onClose();
                }
            }, 'image/jpeg', 0.95);
        }
    };

    if (!isOpen || !photo) return null;

    return createPortal(
        <div className="dialog-backdrop z-[80]">
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Social Media Export"
                className="dialog-panel h-[94dvh] w-[min(1000px,100%)] shadow-2xl lg:h-[80vh]"
            >
                <DialogHeader
                    title="Social Media Export"
                    subtitle={`Preparing: ${photo.name}`}
                    onClose={onClose}
                    closeLabel="Close"
                />

                <div className="flex min-h-0 flex-1 flex-col overflow-hidden sm:flex-row">
                    {/* Left: Preview */}
                    <div className="min-h-0 min-w-0 flex-1 bg-[var(--surface-subtle,#FBF7EF)] p-3 sm:p-6 flex items-center justify-center overflow-hidden">
                        <canvas
                            ref={canvasRef}
                            className="max-w-full max-h-full object-contain shadow-sm border border-[var(--border,#E1D3B9)]"
                        />
                    </div>

                    {/* Right: Controls */}
                    <div className="touch-panel flex max-h-[50%] w-full flex-shrink-0 flex-col gap-4 overflow-y-auto border-t border-[var(--border,#E1D3B9)] p-4 sm:max-h-none sm:w-[300px] sm:border-l sm:border-t-0 sm:p-5">

                        {/* Templates */}
                        <div className="space-y-3">
                            <label className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
                                Template
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                {SOCIAL_TEMPLATES.map(t => (
                                    <button
                                        key={t.id}
                                        onClick={() => setTemplateId(t.id)}
                                        className={`flex flex-col items-center justify-center p-3 rounded-[14px] border transition-all ${templateId === t.id
                                            ? 'border-[var(--text,#1F1E1B)] bg-[var(--sand-50,#F3EBDD)] ring-1 ring-[var(--text,#1F1E1B)]'
                                            : 'border-[var(--border,#E1D3B9)] bg-white hover:border-[var(--text-muted,#6B645B)]'
                                            }`}
                                    >
                                        <div className="text-sm font-semibold">{t.label}</div>
                                        <div className="text-xs text-[var(--text-muted,#6B645B)] mt-1">{t.description}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Background Color */}
                        <div className="space-y-3">
                            <label className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
                                Background
                            </label>
                            <div className="flex items-center gap-3">
                                <input
                                    type="color"
                                    value={bgColor}
                                    onChange={(e) => setBgColor(e.target.value)}
                                    className="h-10 w-10 rounded-full border-0 p-0 overflow-hidden cursor-pointer"
                                />
                                <span className="text-sm font-medium text-[var(--text,#1F1E1B)] uppercase">{bgColor}</span>
                            </div>
                            <div className="flex gap-2">
                                {['#ffffff', '#000000', '#f3ebdd', '#1f1e1b'].map(c => (
                                    <button
                                        key={c}
                                        onClick={() => setBgColor(c)}
                                        className="w-8 h-8 rounded-full border border-[var(--border,#E1D3B9)]"
                                        style={{ backgroundColor: c }}
                                        title={c}
                                    />
                                ))}
                            </div>
                        </div>

                        {/* Spacer */}
                        <div className="flex-1" />

                        {failed ? (
                            <p role="alert" className="text-sm">
                                Could not load the photo. Close this window and try again.
                            </p>
                        ) : null}

                        {/* Export Button */}
                        <button
                            onClick={handleExport}
                            disabled={!imageBitmap}
                            className="disabled:opacity-50 w-full h-12 flex-shrink-0 rounded-full bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)] font-semibold text-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
                        >
                            <span>Download Image</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
