import { describe, expect, it } from 'vitest';

import { TEXTS } from './texts';

const SIGNS = {
  ka: {
    train: 'მატარებელი',
    stations: {
      varketili: 'ვარკეთილი',
      samgori: 'სამგორი',
      isani: 'ისანი',
      aragveli300: '300 არაგველი',
      avlabari: 'ავლაბარი',
      libertySquare: 'თავისუფლების მოედანი',
      rustaveli: 'რუსთაველი',
      marjanishvili: 'მარჯანიშვილი',
      stationSquare: 'სადგურის მოედანი',
      tsereteli: 'წერეთელი',
      technicalUniversity: 'ტექნიკური უნივერსიტეტი',
    },
  },
  ru: {
    train: 'Поезд',
    stations: {
      varketili: 'Варкетили',
      samgori: 'Самгори',
      isani: 'Исани',
      aragveli300: '300 арагвинцев',
      avlabari: 'Авлабари',
      libertySquare: 'Площадь Свободы',
      rustaveli: 'Руставели',
      marjanishvili: 'Марджанишвили',
      stationSquare: 'Вокзальная площадь',
      tsereteli: 'Церетели',
      technicalUniversity: 'Технический университет',
    },
  },
  uk: {
    train: 'Поїзд',
    stations: {
      varketili: 'Варкетілі',
      samgori: 'Самгорі',
      isani: 'Ісані',
      aragveli300: '300 арагвінців',
      avlabari: 'Авлабарі',
      libertySquare: 'Площа Свободи',
      rustaveli: 'Руставелі',
      marjanishvili: 'Марджанішвілі',
      stationSquare: 'Вокзальна площа',
      tsereteli: 'Церетелі',
      technicalUniversity: 'Технічний університет',
    },
  },
  en: {
    train: 'Train',
    stations: {
      varketili: 'Varketili',
      samgori: 'Samgori',
      isani: 'Isani',
      aragveli300: '300 Aragveli',
      avlabari: 'Avlabari',
      libertySquare: 'Liberty Square',
      rustaveli: 'Rustaveli',
      marjanishvili: 'Marjanishvili',
      stationSquare: 'Station Square',
      tsereteli: 'Tsereteli',
      technicalUniversity: 'Technical University',
    },
  },
};

describe('the signs of the metro', () => {
  it('have the train and every station in Georgian, Russian, Ukrainian and English (TECH-126 AC11)', () => {
    expect(TEXTS).toMatchObject(SIGNS);
  });
});
