import React from 'react';
import { render } from '@testing-library/react-native';
import { PrayerWidget } from '../../src/widgets/PrayerWidget';

const SAMPLE_PRAYER_TIMES = {
  Fajr: '05:00',
  Sunrise: '06:30',
  Dhuhr: '12:15',
  Asr: '15:30',
  Maghrib: '18:00',
  Isha: '19:30',
};

function collectNodes(node, type, acc = []) {
  if (!node || typeof node !== 'object') return acc;
  if (node.type === type) acc.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectNodes(child, type, acc);
    }
  }
  return acc;
}

describe('PrayerWidget MA-34 sage palette', () => {
  it('uses the Ultra-Light Sage gradient and #FFFFFF ink throughout', () => {
    const { toJSON } = render(
      <PrayerWidget
        prayerTimes={SAMPLE_PRAYER_TIMES}
        currentPrayerName="Asr"
        nextPrayerName="Maghrib"
        locationName="London"
      />
    );

    const root = toJSON();
    expect(root.props.style.backgroundGradient).toEqual({
      from: '#58805B',
      to: '#486F4C',
      orientation: 'TL_BR',
    });

    const textNodes = collectNodes(root, 'TextWidget');
    expect(textNodes.length).toBeGreaterThan(0);
    for (const node of textNodes) {
      expect(node.props.style.color.toUpperCase()).toBe('#FFFFFF');
    }

    const svgNodes = collectNodes(root, 'SvgWidget');
    expect(svgNodes.length).toBe(3);
    for (const svgNode of svgNodes) {
      expect(svgNode.props.svg).toMatch(/fill="#(?:FFFFFF|ffffff)"/);
      expect(svgNode.props.svg).not.toMatch(/#(bae6fd|cbd5e1|0369a1|f0f9ff)/i);
    }

    const flexNodes = collectNodes(root, 'FlexWidget');
    const activePills = flexNodes.filter(
      (node) => node.props.style?.backgroundColor === 'rgba(11, 46, 32, 0.22)'
    );
    const tintedPills = flexNodes.filter(
      (node) => node.props.style?.backgroundColor === 'rgba(11, 46, 32, 0.16)'
    );

    expect(activePills).toHaveLength(1);
    expect(activePills[0].props.style.borderWidth).toBe(1);
    expect(activePills[0].props.style.borderColor).toBe('rgba(255, 255, 255, 0.28)');
    // Refresh button + Sunrise pill only (inactive prayer pills have no background)
    expect(tintedPills).toHaveLength(2);
  });
});
