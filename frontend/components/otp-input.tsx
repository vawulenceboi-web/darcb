'use client';

import { OTPInput as OTPInputLib, OTPInputContext } from 'input-otp';
import { Zap } from 'lucide-react';
import { useContext } from 'react';

export function OTPInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <OTPInputLib
      maxLength={6}
      value={value}
      onChange={onChange}
      disabled={disabled}
      render={({ slots }) => (
        <div className="flex justify-center gap-2">
          {slots.map((slot, idx) => (
            <Slot key={idx} {...slot} />
          ))}
        </div>
      )}
    />
  );
}

function Slot(
  props: React.HTMLAttributes<HTMLDivElement> & {
    char: string | null;
    hasFakeCaret: boolean;
    isActive: boolean;
  }
) {
  const { char, hasFakeCaret, isActive } = props;
  const context = useContext(OTPInputContext);
  const isComplete = context?.slots?.every((slot) => slot.char !== null) ?? false;

  return (
    <div
      className={`
        relative w-12 h-12 text-center text-xl font-semibold rounded-lg border-2 transition-all
        ${isActive ? 'border-primary bg-primary/5' : 'border-input bg-card'}
        ${isComplete ? 'border-primary' : ''}
        ${char ? 'text-foreground' : 'text-muted-foreground'}
        flex items-center justify-center
      `}
    >
      {char && <span>{char}</span>}
      {hasFakeCaret && (
        <Zap className="w-4 h-4 text-primary absolute animate-pulse" />
      )}
    </div>
  );
}
