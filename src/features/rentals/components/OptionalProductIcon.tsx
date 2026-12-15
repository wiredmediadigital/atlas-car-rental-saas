import {
  Baby,
  MapPin,
  Package,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  type LucideProps,
} from 'lucide-react'

import type { RentalChargeKind } from '@/types/database'

export function OptionalProductIcon({ kind, ...props }: LucideProps & { kind: RentalChargeKind }) {
  switch (kind) {
    case 'insurance':
      return <ShieldCheck {...props} />
    case 'additional_driver':
      return <Users {...props} />
    case 'child_seat':
      return <Baby {...props} />
    case 'delivery':
      return <Truck {...props} />
    case 'collection':
      return <MapPin {...props} />
    case 'cleaning':
      return <Sparkles {...props} />
    case 'administrative_fee':
      return <ReceiptText {...props} />
    case 'base_rental':
    case 'late_return':
    case 'fuel':
    case 'damage':
    case 'adjustment':
    case 'discount':
    case 'cancellation_fee':
    case 'distance':
    case 'toll':
    case 'traffic_violation':
    case 'other':
      return <Package {...props} />
  }
}
