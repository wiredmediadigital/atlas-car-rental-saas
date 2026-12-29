import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { paths, vehicleDetailPath } from '@/app/routes/paths'
import { PageHeader, useToast } from '@/components/ui'
import { VehicleForm } from '@/features/vehicles/components/VehicleForm'
import { useCreateVehicle, useVehicleCategories } from '@/features/vehicles/queries'
import type { VehicleFormValues } from '@/features/vehicles/schemas'
import { useOrganization } from '@/features/workspace/workspace-context'

export function VehicleNewPage() {
  const organization = useOrganization()
  /*
   * The agency's categories, for the vehicle form's Category field. The page
   * owns the fetch so the form can stay a pure component.
   */
  const categoriesQuery = useVehicleCategories()

  const navigate = useNavigate()
  const toast = useToast()
  const create = useCreateVehicle()
  /*
   * The refusal itself, not a sentence made from it.
   *
   * UAT-002: the form is the only thing that knows which box a constraint is
   * about, so it is handed the error and decides between a field and a
   * banner. See `VehicleForm`'s `submitError`.
   */
  const [error, setError] = useState<unknown>(null)

  const handleSubmit = (values: VehicleFormValues) => {
    setError(null)
    create.mutate(values, {
      onSuccess: (vehicle) => {
        toast.success('Vehicle added', `${vehicle.make} ${vehicle.model} is now in your fleet.`)
        // Straight to the new vehicle, where photos and documents are added.
        void navigate(vehicleDetailPath(vehicle.id), { replace: true })
      },
      onError: (cause) => setError(cause),
    })
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          to={paths.vehicles}
          className="text-ink-muted hover:text-ink inline-flex items-center gap-1.5 text-[0.8125rem]"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Fleet
        </Link>
      </div>

      <PageHeader
        title="Add a vehicle"
        eyebrow="Fleet"
        description="Only the make, model, plate, rate and odometer are needed to start. Everything else can follow."
      />

      <VehicleForm
        currency={organization.default_currency}
        categories={categoriesQuery.data ?? []}
        submitLabel="Add vehicle"
        isSubmitting={create.isPending}
        submitError={error}
        onSubmit={handleSubmit}
        onCancel={() => void navigate(paths.vehicles)}
      />
    </div>
  )
}
