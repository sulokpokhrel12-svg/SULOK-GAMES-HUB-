import confetti from 'canvas-confetti';
import { Gift } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, formatNpr } from '../lib/api.ts';

interface SurpriseRewardRevealProps {
  productId: number;
  productName: string;
  originalPrice: number;
  logoUrl?: string;
  onResolved: (result: {
    discountAmount: number;
    finalAmount: number;
    surpriseToken: string | null;
  }) => void;
}

export function SurpriseRewardReveal({
  productId,
  productName,
  originalPrice,
  logoUrl,
  onResolved,
}: SurpriseRewardRevealProps) {
  const [stage, setStage] = useState<'opening' | 'revealed'>('opening');
  const [reward, setReward] = useState<{
    eligible: boolean;
    discountAmount: number;
    finalAmount: number;
    surpriseToken: string | null;
  } | null>(null);
  const resolvedRef = useRef(onResolved);
  resolvedRef.current = onResolved;

  useEffect(() => {
    let cancelled = false;
    setStage('opening');
    setReward(null);

    apiFetch<{
      eligible: boolean;
      discountAmount: number;
      finalAmount: number;
      surpriseToken: string | null;
    }>('/api/discounts/roll', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    })
      .then((res) => {
        if (cancelled) return;
        if (!res.eligible || res.discountAmount <= 0) {
          resolvedRef.current({
            discountAmount: 0,
            finalAmount: res.finalAmount ?? originalPrice,
            surpriseToken: null,
          });
          return;
        }

        setTimeout(() => {
          if (cancelled) return;
          setReward(res);
          setStage('revealed');
          confetti({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.58 },
            colors: ['#facc15', '#f59e0b', '#38bdf8', '#34d399'],
          });
        }, 700);
      })
      .catch(() => {
        if (cancelled) return;
        resolvedRef.current({
          discountAmount: 0,
          finalAmount: originalPrice,
          surpriseToken: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [productId, originalPrice]);

  if (stage === 'revealed' && reward) {
    return (
      <div className="rounded-2xl border border-amber-400/45 bg-gradient-to-br from-[#120e05] via-[#0d1326] to-[#080d1d] p-5 text-center space-y-4 shadow-xl shadow-amber-500/15">
        <div className="mx-auto w-fit rounded-2xl border border-amber-400/45 bg-[#04050a] p-2 shadow-xl shadow-amber-500/15">
          <img
            src={logoUrl || '/sulok-logo.svg'}
            alt="SULOK GAMES HUB"
            referrerPolicy="no-referrer"
            className="h-24 w-auto rounded-xl object-contain"
          />
        </div>
        <div className="space-y-1">
          <p className="font-display text-lg font-extrabold tracking-wide text-amber-300">
            SURPRISE! YOU UNLOCKED AN INSTANT REWARD!
          </p>
          <p className="text-sm text-slate-300">
            Instant Discount Applied on <span className="font-semibold text-white">{productName}</span>
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#060913]/85 border border-slate-800 p-3.5 text-center">
          <div>
            <p className="text-[11px] text-slate-400">Package Price</p>
            <p className="font-mono-tabular text-sm text-slate-400 line-through mt-0.5">
              {formatNpr(originalPrice)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-emerald-400">Instant Discount</p>
            <p className="font-mono-tabular text-sm font-bold text-emerald-300 mt-0.5">
              - {formatNpr(reward.discountAmount)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-amber-300">Final Payable</p>
            <p className="font-mono-tabular text-base font-bold text-white mt-0.5">
              {formatNpr(reward.finalAmount)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onResolved({
              discountAmount: reward.discountAmount,
              finalAmount: reward.finalAmount,
              surpriseToken: reward.surpriseToken,
            })
          }
          className="w-full py-3 px-4 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-lg shadow-amber-500/20 transition-all"
        >
          Continue to Payment ({formatNpr(reward.finalAmount)})
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#0e1530] to-[#080d1d] p-7 text-center space-y-4">
      <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-amber-500/25 to-violet-500/25 blur-xl" />
        <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-600 flex items-center justify-center border border-amber-300/40 shadow-xl shadow-amber-500/20 animate-gift-shake">
          <Gift className="w-8 h-8 text-black" />
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="font-display text-lg font-bold text-white">Preparing Checkout...</h3>
        <p className="text-xs text-slate-400">Calculating your payable order summary</p>
      </div>
    </div>
  );
}
