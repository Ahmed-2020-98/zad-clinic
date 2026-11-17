import { BookingForm } from "../booking-form";
import { Sparkle, ZadMark } from "../mark";

/** The booking form; every page has one at #book so the header and the phone bar can jump to it. */
export function BookSection({ defaultService, title }: { defaultService?: string; title?: string }) {
  return (
    <section id="book" className="on-dark grain relative scroll-mt-6 overflow-hidden bg-petrol-deep text-white">
      <ZadMark className="pointer-events-none absolute -bottom-24 -start-20 h-[34rem] w-auto text-white/[0.04]" />
      <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-24 lg:grid-cols-[0.9fr_1.1fr] lg:px-10 lg:py-28">
        <div className="reveal">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-gold">
            <Sparkle className="size-3.5" /> احجز موعدك
          </p>
          <h2 className="font-display text-4xl font-bold leading-snug md:text-5xl">
            {title ?? (
              <>
                سيب بياناتك،
                <br />
                <span className="text-gold">واحنا نكلمك</span>
              </>
            )}
          </h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-white/70">فريق الاستقبال هيتواصل معاك يأكد الموعد والفرع والطبيب المناسب لحالتك.</p>
        </div>
        <div className="on-light reveal rounded-[2rem] bg-paper p-6 text-ink shadow-2xl md:p-10">
          <BookingForm defaultService={defaultService} />
        </div>
      </div>
    </section>
  );
}
