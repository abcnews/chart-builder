<script lang="ts">
  import { LayerCake, Svg, Html } from 'layercake';
  import { Tween } from 'svelte/motion';
  import { scaleOrdinal, scaleTime, scaleLinear } from 'd3-scale';
  import { prefersReducedMotion } from '@abcnews/env-utils';
  import AxisX from './layercake-components/AxisX.svg.svelte';
  import AxisY from './layercake-components/AxisY.svg.svelte';
  import Annotations from './layercake-components/Annotations.html.svelte';
  import Arrows from './layercake-components/Arrows.svg.svelte';
  import BackgroundHighlights from './layercake-components/BackgroundHighlights.svelte';
  import Lines from './layercake-components/Lines.svg.svelte';
  import type { Snippet } from 'svelte';
  import { parseManualTicks } from '../lib/data-helpers';
  import {
    getFlatData,
    getGroupedData,
    getDefaultPalette,
    getDomain,
    getAxisLabelFormatter
  } from '../lib/state-accessors';
  import { ANIMATION_DURATION, ANIMATION_EASING, plotPadding } from '../lib/constants';
  import { untrack } from 'svelte';
  import { updateData } from '../lib/state-management';
  import { TypographyProvider } from '@abcnews/components-storylab';
  import { getVisState } from '../lib/context';

  const visState = getVisState();

  interface Props {
    editorLayer?: Snippet;
  }

  let { editorLayer }: Props = $props();

  type Domain = [number, number];

  /**
   * Linear interpolation of domain bounds results in non-linear changes for points when rendered to the screen. This
   * function interpolates the bounds (min/max) non-linearly in a way that creates linear interpolation for points on
   * the scale.
   *
   * One limitation of this function is that it can only handle positive numbers and spans.
   * TODO: find a solution that can handle bounds that cross zero and/or are reversed.
   *
   * @param from The start of the interpolation
   * @param to The end of the interpolation
   */
  function interpolateDomain(from: Domain | undefined, to: Domain | undefined) {
    // Nothing to interpolate between, return end domain
    if (!from || !to) return () => to;

    // How big are our domains?
    const spanA = from[1] - from[0];
    const spanB = to[1] - to[0];

    // Can't handle zero or negative spans
    if (spanA <= 0 || spanB <= 0) return () => to;

    // Convert domain space into screen space
    return (t: number): Domain => {
      const w = (t * spanA) / (t * spanA + (1 - t) * spanB);
      return [from[0] + (to[0] - from[0]) * w, from[1] + (to[1] - from[1]) * w];
    };
  }

  const tweenConfig = $derived({
    // Reduced motion timing is purposely non-zero, otherwise the transitions occur immediately
    // and are difficult to see that a change has occurred.
    duration: $prefersReducedMotion ? 100 : ANIMATION_DURATION,
    easing: ANIMATION_EASING
  });

  // Load these into state via an effect to avoid use of #await. If the config changes so a new data needs to be fetched
  // we don't want the UI to change to an awaiting state while it's loading.
  $effect(() => updateData(visState));

  let flatData = $derived(getFlatData(visState.config.series, visState.config.data, visState.data));
  let groupedData = $derived(getGroupedData(visState.config.series, visState.config.data, visState.data));

  // TODO: Warn if there are too many categories.
  let seriesColors = $derived(getDefaultPalette(visState.config.series));

  let xAxisDataType = $derived(visState.config.axes.x.type);
  let yAxisDataType = $derived(visState.config.axes.y.type);

  let formatLabelX = $derived(xAxisDataType && getAxisLabelFormatter(visState.config.axes.x, xAxisDataType));
  let formatLabelY = $derived(yAxisDataType && getAxisLabelFormatter(visState.config.axes.y, yAxisDataType));

  let xTicks = $derived(parseManualTicks(visState.config.axes.x.ticks, xAxisDataType));
  let yTicks = $derived(parseManualTicks(visState.config.axes.y.ticks, yAxisDataType));

  let chartWidth: number = $state(0);

  let xDomain = $derived(
    getDomain(
      [visState.config.axes.x.domain.min, visState.config.axes.x.domain.max],
      flatData.map(d => d.x),
      xAxisDataType
    )
  );
  let yDomain = $derived(
    getDomain(
      [visState.config.axes.y.domain.min, visState.config.axes.y.domain.max],
      flatData.map(d => d.y),
      yAxisDataType
    )
  );

  let xAxisDomainTween = $derived.by(() => {
    if (xAxisDataType === 'number' || xAxisDataType === 'date')
      return Tween.of(() => untrack(() => xDomain || ([0, 0] as [number, number])), {
        ...tweenConfig,
        interpolate: interpolateDomain
      });
    return undefined;
  });

  let yAxisDomainTween = $derived.by(() => {
    if (yAxisDataType === 'number' || yAxisDataType === 'date')
      return Tween.of(() => untrack(() => yDomain || ([0, 0] as [number, number])), {
        ...tweenConfig,
        interpolate: interpolateDomain
      });
    return undefined;
  });

  $effect(() => {
    if (xDomain && xAxisDomainTween) {
      xAxisDomainTween.target = xDomain;
    }
  });

  $effect(() => {
    if (yDomain && yAxisDomainTween) {
      yAxisDomainTween.target = yDomain;
    }
  });

  /** Number of ticks to show on the x axis */
  const xTicksComputed = $derived.by(() => {
    const ESTIMATED_CHARACTER_WIDTH = 12;
    const TICK_LABEL_GAP = 16;

    // Custom ticks provided, return directly
    if (xTicks) return xTicks;

    // Fallback simple chartWidth / 130px calculation
    if (!xDomain) return Math.floor(chartWidth / 130);

    const tempScale =
      xAxisDataType === 'date'
        ? scaleTime().domain(xDomain as unknown as Date[])
        : scaleLinear().domain(xDomain as unknown as number[]);

    // Generate some temporary ticks
    const sampleTicks = tempScale.ticks(10);

    // Count the (formatted) string length
    const maxLabelLength = Math.max(
      ...sampleTicks.map((t: Date | number) => {
        const label = formatLabelX ? String(formatLabelX(t as never)) : String(t);
        return label.length;
      }),
      1
    );

    return Math.floor(chartWidth / (maxLabelLength * ESTIMATED_CHARACTER_WIDTH + TICK_LABEL_GAP));
  });

  const sources = $derived(visState.config.sources.filter(d => !d.deleted));
</script>

<TypographyProvider>
  <div
    class="visualisation"
    bind:clientWidth={chartWidth}
    style:--plot-padding-left={`${plotPadding.left}px`}
    style:--plot-padding-right={`${plotPadding.right}px`}
  >
    <header>
      {#if visState.config.title && visState.config.title.length > 0}
        <h2 class="chart-title">{visState.config.title}</h2>
      {/if}
      {#if visState.config.subtitle && visState.config.subtitle.length > 0}
        <h3 class="chart-subtitle">{visState.config.subtitle}</h3>
      {/if}
    </header>

    <LayerCake
      padding={plotPadding}
      x="x"
      y="y"
      z="series"
      xDomain={xAxisDomainTween ? xAxisDomainTween.current : xDomain}
      yDomain={yAxisDomainTween ? yAxisDomainTween.current : yDomain}
      zScale={scaleOrdinal()}
      zRange={seriesColors}
      {flatData}
      data={groupedData}
    >
      <Html overflow="hidden">
        <BackgroundHighlights />
      </Html>
      <Svg>
        <AxisX
          gridlines={false}
          ticks={xTicksComputed}
          format={formatLabelX}
          dy={14}
          baseline={visState.config.axes.x.baseline}
          tickMarks
        />
        <AxisY ticks={yTicks || 4} format={formatLabelY} />
      </Svg>
      <Svg overflow="hidden">
        <Lines />
      </Svg>
      <Html>
        <Annotations />
      </Html>
      <Svg>
        <Arrows />
      </Svg>
      {@render editorLayer?.()}
    </LayerCake>

    {#if (visState.config.description && visState.config.description.length > 0) || sources.length}
      <footer>
        {#if visState.config.description}<p>{visState.config.description}</p>{/if}
        {#if sources.length > 0}
          <p>
            Sources:
            {#each sources as source, i}
              {#if i > 0}·
              {/if}{#if source.url && source.url.length > 0}<a href={source.url}>{source.label}</a>{:else}<span
                  >{source.label}</span
                >{/if}
            {/each}
          </p>
        {/if}
      </footer>
    {/if}
  </div>
</TypographyProvider>

<style lang="scss">
  /* TODO: Dark mode not supported yet. */
  .visualisation {
    background: white;
    container-type: inline-size;
    overflow: hidden;
    /* MOBILE_MAX=462 */
  }
  div {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
  }

  header,
  footer {
    margin: 1.25em 1em;

    > :first-child {
      margin-top: 0;
    }
    > :last-child {
      margin-bottom: 0;
    }
  }

  .chart-title {
    font-family: var(--sl-font-stack-sans);
    font-size: 18px;
    color: var(--od-colour-text-primary, black);
  }

  @container (width > 462px) {
    .chart-title {
      font-size: 20px;
    }
  }
</style>
