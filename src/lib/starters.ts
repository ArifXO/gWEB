import type { RoutineItem } from './types'

const it = (exerciseId: string, sets: number, reps: number, rest = 90): RoutineItem => ({ exerciseId, sets, reps, rest })

/** Plain starter plans that load as normal, editable routines. They take turns in the order listed. */
export const STARTERS: { name: string; blurb: string; routines: { name: string; items: RoutineItem[] }[] }[] = [
  {
    name: 'Full body, 3 days',
    blurb: 'A then B, about 3 times a week. Good for starting out.',
    routines: [
      { name: 'Full Body A', items: [it('back-squat', 3, 8, 120), it('bench-press', 3, 8, 120), it('barbell-row', 3, 10), it('lateral-raise', 3, 12, 60), it('plank', 3, 30, 60)] },
      { name: 'Full Body B', items: [it('deadlift', 3, 5, 150), it('overhead-press', 3, 8, 120), it('lat-pulldown', 3, 10), it('walking-lunge', 3, 10), it('dumbbell-curl', 3, 12, 60)] },
    ],
  },
  {
    name: 'Upper / Lower, 4 days',
    blurb: 'Upper then Lower, about 4 times a week.',
    routines: [
      { name: 'Upper', items: [it('bench-press', 4, 8, 120), it('barbell-row', 4, 8, 120), it('seated-dumbbell-shoulder-press', 3, 10), it('lat-pulldown', 3, 10), it('triceps-pushdown', 3, 12, 60), it('dumbbell-curl', 3, 12, 60)] },
      { name: 'Lower', items: [it('back-squat', 4, 6, 150), it('romanian-deadlift', 3, 8, 120), it('leg-press', 3, 10), it('lying-leg-curl', 3, 12, 60), it('standing-calf-raise', 4, 12, 60)] },
    ],
  },
  {
    name: 'Push / Pull / Legs, 6 days',
    blurb: 'Push, Pull, Legs in turn. Each muscle twice a week if you train 6 days.',
    routines: [
      { name: 'Push', items: [it('bench-press', 4, 8, 120), it('incline-dumbbell-press', 3, 10), it('overhead-press', 3, 8, 120), it('lateral-raise', 3, 15, 60), it('rope-pushdown', 3, 12, 60)] },
      { name: 'Pull', items: [it('deadlift', 3, 5, 150), it('pull-up', 3, 8, 120), it('seated-cable-row', 3, 10), it('face-pull', 3, 15, 60), it('hammer-curl', 3, 12, 60)] },
      { name: 'Legs', items: [it('back-squat', 4, 8, 150), it('romanian-deadlift', 3, 10, 120), it('leg-extension', 3, 12, 60), it('seated-leg-curl', 3, 12, 60), it('standing-calf-raise', 4, 12, 60)] },
    ],
  },
]
