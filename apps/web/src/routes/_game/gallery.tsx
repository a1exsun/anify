import { createFileRoute } from '@tanstack/react-router';
import { Gallery } from '@/components/gallery/Gallery';
import { GlassContainer } from '@/components/ui/glass-card';

export const Route = createFileRoute('/_game/gallery')({
  component: GalleryPage,
});

function GalleryPage() {
  return (
    <GlassContainer className="!p-0">
      {/* Hero Section */}
      <section className="flex flex-col items-center justify-center px-4 pb-8 pt-16 text-center md:pt-24">
        <h1 className="text-xl font-bold italic leading-tight tracking-tight text-white md:text-2xl lg:text-3xl">
          <span className="font-serif not-italic tracking-wider text-lime-400">EchoMemory</span>
        </h1>
      </section>

      {/* Gallery */}
      <Gallery />
    </GlassContainer>
  );
}
