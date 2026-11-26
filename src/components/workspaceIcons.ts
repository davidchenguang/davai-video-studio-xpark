import { Aperture, AudioLines, Clapperboard, Crop, FileText, Film, Image as ImageIcon, ImagePlus, Layers, Library, ListVideo, MapPin, Music2, Paintbrush, Scissors, Settings, Shirt, SkipForward, Users, WandSparkles, Watch, type LucideIcon } from 'lucide-react'
import type { WorkspaceIconName } from '../lib/workspaceCatalog'

const icons: Record<WorkspaceIconName, LucideIcon> = {
  draft: FileText,
  video: WandSparkles,
  continue: SkipForward,
  ltx: Aperture,
  ripple: Layers,
  'image-h3': ImagePlus,
  image: ImageIcon,
  edit: Paintbrush,
  music: AudioLines,
  'music-3': Music2,
  prep: Crop,
  character: Users,
  hair: Scissors,
  wardrobe: Shirt,
  accessory: Watch,
  location: MapPin,
  queue: ListVideo,
  library: Library,
  clip: Film,
  movie: Clapperboard,
  settings: Settings,
}

/** Resolves a catalog icon key to its Lucide component. */
export function workspaceIcon(name: WorkspaceIconName): LucideIcon {
  return icons[name]
}
