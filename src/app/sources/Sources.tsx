import { For } from 'solid-js';

const SOURCES = [
  { name: 'Demandes de valeurs foncières (DVF)',
    text: 'Ventes immobilières des cinq dernières années, publiées par la Direction générale des Finances publiques. Les prix et volumes affichés en sont issus.',
    href: 'https://www.data.gouv.fr/fr/datasets/demandes-de-valeurs-foncieres/' },
  { name: 'Cadastre',
    text: 'Sections et parcelles cadastrales.',
    href: 'https://cadastre.data.gouv.fr' },
  { name: 'Découpage administratif',
    text: 'Contours et noms des communes, intercommunalités et départements.',
    href: 'https://geo.api.gouv.fr' },
  { name: 'Base de données nationale des bâtiments (BDNB)',
    text: 'Diagnostics de performance énergétique rattachés aux parcelles.',
    href: 'https://www.data.gouv.fr/datasets/base-de-donnees-nationale-des-batiments/' },
  { name: 'Registre national des copropriétés',
    text: 'Copropriétés immatriculées.',
    href: 'https://www.data.gouv.fr/datasets/registre-national-dimmatriculation-des-coproprietes/' },
  { name: 'Géoplateforme IGN',
    text: "Recherche d'adresses et de parcelles, photographies aériennes.",
    href: 'https://geoservices.ign.fr' },
  { name: 'OpenMapTiles et OpenStreetMap',
    text: 'Fond de carte (style OSM Bright).',
    href: 'https://www.openstreetmap.org/copyright' },
];

export default function Sources() {
  return (
    <div class="absolute inset-0 overflow-y-auto">
      <div class="mx-auto max-w-2xl p-6">
        <h1 class="text-xl font-semibold">Sources des données</h1>
        <p class="mt-2 text-sm text-slate-600">
          Immo Pricing est un site indépendant : ce n'est pas un service officiel de l'État. Il réutilise des
          données publiques ouvertes, interrogées en direct auprès des services ci-dessous.
        </p>
        <ul class="mt-4 flex flex-col gap-3">
          <For each={SOURCES}>
            {(s) => (
              <li class="rounded-md border border-slate-200 bg-white p-3">
                <a class="font-medium underline decoration-slate-300 hover:decoration-slate-900" href={s.href} target="_blank" rel="noopener noreferrer">
                  {s.name} ↗
                </a>
                <p class="text-sm text-slate-600">{s.text}</p>
              </li>
            )}
          </For>
        </ul>
        <p class="mt-4 text-sm text-slate-600">
          L'Alsace, la Moselle et Mayotte ne sont pas couvertes par DVF. Les prix au m² sont des médianes calculées
          sur les ventes de maisons, d'appartements et de locaux.
        </p>
      </div>
    </div>
  );
}
