import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useLspStatusForFile } from '@/lib/monaco-lsp/monaco-lsp-status'

export function LspStatusSegment(): React.JSX.Element | null {
  const t = useTranslate()
  const activeFilePath = useAppStoreFields(
    ['activeTabType', 'openFiles', 'activeFileId'],
    (state) =>
      state.activeTabType === 'editor'
        ? (state.openFiles.find((file) => file.id === state.activeFileId)?.filePath ?? null)
        : null
  )
  const status = useLspStatusForFile(activeFilePath)
  if (!status) {
    return null
  }
  const starting = status.state === 'starting'
  const badge = t('auto.components.status.bar.LspStatusSegment.badge', 'LSP')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex cursor-default items-center gap-1.5 text-2xs text-muted-foreground">
          <span
            className={cn(
              'size-1.5 rounded-full',
              starting ? 'motion-safe:animate-pulse bg-status-warning' : 'bg-status-success'
            )}
          />
          {status.serverId ?? badge}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {starting
          ? t('auto.components.status.bar.LspStatusSegment.starting', 'Language server starting…')
          : t(
              'auto.components.status.bar.LspStatusSegment.running',
              'Language server · {{server}}',
              {
                server: status.serverId ?? badge
              }
            )}
      </TooltipContent>
    </Tooltip>
  )
}
