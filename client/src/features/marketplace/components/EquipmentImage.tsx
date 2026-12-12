import { Tent } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';

export function EquipmentImage({
  src,
  alt,
  className,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  if (!src || errored) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center bg-gradient-to-br from-orange-50 to-amber-50 text-brand-primary/60',
          className,
        )}
      >
        <Tent className="h-8 w-8" />
        <span className="mt-1 text-[11px] font-medium text-zinc-500">TentKart Equipment</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setErrored(true)}
      className={cn('object-cover', className)}
    />
  );
}
