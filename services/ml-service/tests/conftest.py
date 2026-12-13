"""pytest ayarı: app/ ve üretilen gRPC stub'ları (gen/) içe aktarılabilsin."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "gen")]
