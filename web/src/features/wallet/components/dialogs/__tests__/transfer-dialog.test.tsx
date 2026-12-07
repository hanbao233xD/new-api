/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { TransferDialog } from '../transfer-dialog'

it('allows one quota unit to be transferred without the former minimum', async () => {
  const confirm = vi.fn().mockResolvedValue(true)
  render(
    <TransferDialog
      open
      onOpenChange={vi.fn()}
      onConfirm={confirm}
      availableQuota={1}
      transferring={false}
    />
  )
  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  expect(confirm).toHaveBeenCalledWith(1, false)
})

it('uses server-side all mode instead of a rounded display amount', async () => {
  const confirm = vi.fn().mockResolvedValue(true)
  render(
    <TransferDialog
      open
      onOpenChange={vi.fn()}
      onConfirm={confirm}
      availableQuota={17}
      transferring={false}
    />
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Transfer all rewards' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  expect(confirm).toHaveBeenCalledWith(0, true)
})

it('prevents empty and busy wallets from submitting', () => {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    onConfirm: vi.fn(),
    availableQuota: 0,
    transferring: false,
  }
  const view = render(<TransferDialog {...props} />)
  expect(screen.getByRole('button', { name: 'Transfer' })).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Transfer all rewards' })
  ).toBeDisabled()
  view.rerender(<TransferDialog {...props} availableQuota={17} transferring />)
  expect(screen.getByRole('button', { name: 'Transfer' })).toBeDisabled()
})

it('does not close the dialog when the transfer fails', async () => {
  const close = vi.fn()
  render(
    <TransferDialog
      open
      onOpenChange={close}
      onConfirm={async () => false}
      availableQuota={17}
      transferring={false}
    />
  )
  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})
