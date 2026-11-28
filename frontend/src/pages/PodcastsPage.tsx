import { useEffect, useState } from "react";
import { ChevronLeft, Mic, Pause, Play, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Podcast, PodcastEpisode, Track } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayerStore } from "@/store/player";
import { cn, formatDuration } from "@/lib/utils";

const GENRES = ["Technology", "Comedy", "News", "True Crime", "Business", "Science"];

function episodeAsTrack(episode: PodcastEpisode, podcast: Podcast): Track {
  return {
    id: `podcast-${podcast.id}-${episode.id}`,
    source: "podcast",
    title: episode.title,
    duration: episode.duration,
    preview: "",
    has_full_audio: true,
    stream_url: episode.audio,
    artist: { id: podcast.id, name: podcast.author || podcast.title },
    album: { id: podcast.id, title: podcast.title, cover: episode.artwork || podcast.artwork },
  };
}

function episodeDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function PodcastGrid({ items, onPick }: { items: Podcast[]; onPick: (podcast: Podcast) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((podcast) => (
        <button key={podcast.id} type="button" onClick={() => onPick(podcast)} className="group min-w-0 text-left">
          <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-white/[0.06]">
            {podcast.artwork ? (
              <img
                src={podcast.artwork}
                alt={podcast.title}
                loading="lazy"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-white/25">
                <Mic className="h-8 w-8" />
              </div>
            )}
          </div>
          <p className="mt-2 truncate text-sm font-semibold">{podcast.title}</p>
          <p className="truncate text-xs text-white/50">{podcast.author}</p>
        </button>
      ))}
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="aspect-square rounded-xl" />
          <Skeleton className="h-3 w-3/4 rounded" />
        </div>
      ))}
    </div>
  );
}

export function PodcastsPage() {
  const playContext = usePlayerStore((state) => state.playContext);
  const togglePlay = usePlayerStore((state) => state.togglePlay);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const currentId = usePlayerStore((state) => state.queue[state.index]?.id);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Podcast[]>([]);
  const [searching, setSearching] = useState(false);
  const [featured, setFeatured] = useState<Podcast[] | null>(null);
  const [selected, setSelected] = useState<Podcast | null>(null);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .podcastSearch("")
      .then((data) => {
        if (alive) setFeatured(data.items);
      })
      .catch(() => {
        if (alive) setFeatured([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .podcastSearch(term)
        .then((data) => {
          if (!alive) return;
          setResults(data.items);
          setError("");
        })
        .catch(() => {
          if (alive) setError("Podcast search is unavailable right now.");
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    setLoadingEpisodes(true);
    setEpisodes([]);
    api
      .podcastEpisodes(selected.id)
      .then((data) => {
        if (alive) setEpisodes(data.items);
      })
      .catch(() => {
        if (alive) setError("Could not load this podcast's episodes.");
      })
      .finally(() => {
        if (alive) setLoadingEpisodes(false);
      });
    return () => {
      alive = false;
    };
  }, [selected?.id]);

  function playEpisode(episode: PodcastEpisode) {
    if (!selected) return;
    const track = episodeAsTrack(episode, selected);
    if (currentId === track.id) {
      togglePlay();
      return;
    }
    playContext([track], 0, selected.title);
  }

  return (
    <div className="animate-fade-up pb-12">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[300px] bg-[radial-gradient(ellipse_at_top,rgba(255,138,76,0.14),transparent_65%)]" />

      {selected ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="flex items-center gap-1 text-xs font-semibold text-white/55 transition hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
            All podcasts
          </button>

          <div className="mt-5 flex items-end gap-5">
            <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-white/[0.06] shadow-2xl sm:h-36 sm:w-36">
              {selected.artwork ? (
                <img src={selected.artwork} alt={selected.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-white/25">
                  <Mic className="h-10 w-10" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">Podcast</p>
              <h1 className="mt-1 line-clamp-2 text-2xl font-extrabold tracking-tight sm:text-4xl">{selected.title}</h1>
              <p className="mt-1 truncate text-sm text-white/55">{selected.author}</p>
              <p className="mt-1 text-xs text-white/40">
                {[selected.genre, episodes.length ? `${episodes.length} episodes` : ""].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-1">
            {loadingEpisodes ? (
              Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)
            ) : episodes.length ? (
              episodes.map((episode) => {
                const active = currentId === episodeAsTrack(episode, selected).id;
                const playing = active && isPlaying;
                return (
                  <button
                    key={episode.id}
                    type="button"
                    onClick={() => playEpisode(episode)}
                    className={cn(
                      "group flex w-full items-start gap-3 rounded-lg px-2 py-3 text-left transition hover:bg-white/[0.05]",
                      active && "bg-white/[0.06]",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition group-hover:bg-primary group-hover:text-black",
                        active && "bg-primary text-black",
                      )}
                    >
                      {playing ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm font-semibold", active ? "text-primary" : "text-white")}>
                        {episode.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-white/45">
                        {[episodeDate(episode.published), episode.duration ? formatDuration(episode.duration) : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {episode.description && (
                        <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-white/55">
                          {episode.description}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            ) : (
              <p className="py-16 text-center text-sm text-white/45">No episodes in this feed.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="relative pt-4">
          <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Podcasts</h1>
          <p className="mt-1 text-sm text-white/50">Search any show and play its latest episodes.</p>

          <div className="relative mt-6 max-w-xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search podcasts"
              className="h-11 w-full rounded-full border border-white/10 bg-white/[0.06] pl-11 pr-4 text-sm text-white placeholder:text-white/40 focus:border-white/25 focus:outline-none"
            />
          </div>

          {!query.trim() && (
            <div className="mt-4 flex flex-wrap gap-2">
              {GENRES.map((genre) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => setQuery(genre)}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:border-white/25 hover:text-white"
                >
                  {genre}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mt-5 rounded-xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <div className="mt-7">
            {query.trim() ? (
              searching ? (
                <GridSkeleton />
              ) : results.length ? (
                <PodcastGrid items={results} onPick={setSelected} />
              ) : (
                <p className="py-16 text-center text-sm text-white/45">No podcasts match “{query.trim()}”.</p>
              )
            ) : featured === null ? (
              <GridSkeleton />
            ) : featured.length ? (
              <>
                <h2 className="mb-4 text-lg font-bold">Top podcasts</h2>
                <PodcastGrid items={featured} onPick={setSelected} />
              </>
            ) : (
              <div className="flex flex-col items-center gap-3 py-16 text-center text-white/45">
                <Mic className="h-10 w-10" />
                <p className="text-sm">Try a topic above, or search for a show by name.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
