import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { resolveFallbackEquipmentImage } from '@/lib/visualAssets';

export function EquipmentImage({
  src,
  alt,
  fallbackHint,
  className,
}: {
  src: string | null | undefined;
  alt: string;
  fallbackHint?: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  const fallbackSrc = resolveFallbackEquipmentImage(fallbackHint || alt);
  const resolvedSrc = !src || errored ? fallbackSrc : src;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      onError={() => {
        if (!errored) setErrored(true);
      }}
      className={cn('object-cover', className)}
    />
  );
}
