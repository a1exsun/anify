import z from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { Collaborators } from '@/features/collaborators'

const collaboratorsSearchSchema = z.object({
  page: z.number().optional().catch(1),
  pageSize: z.number().optional().catch(10),
  email: z.string().optional().catch(''),
})

export const Route = createFileRoute('/_authenticated/collaborators/')({
  validateSearch: collaboratorsSearchSchema,
  component: Collaborators,
})
