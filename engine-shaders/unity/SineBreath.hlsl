#ifndef JUBENSHA_SINE_BREATH_INCLUDED
#define JUBENSHA_SINE_BREATH_INCLUDED

// Unity Shader Graph Custom Function source.
// Time is seconds; PhaseOffset is normalized cycles (0..1), not radians.
void SineBreath_float(
    float Time,
    float Period,
    float PhaseOffset,
    float MinValue,
    float MaxValue,
    out float RawBreath01,
    out float SoftBreath01,
    out float Value)
{
    float safePeriod = max(abs(Period), 0.001);
    float phase = (Time / safePeriod + PhaseOffset) * 6.28318530718;
    RawBreath01 = sin(phase) * 0.5 + 0.5;
    SoftBreath01 = RawBreath01 * RawBreath01 * (3.0 - 2.0 * RawBreath01);
    Value = lerp(MinValue, MaxValue, SoftBreath01);
}

void SineBreath_half(
    half Time,
    half Period,
    half PhaseOffset,
    half MinValue,
    half MaxValue,
    out half RawBreath01,
    out half SoftBreath01,
    out half Value)
{
    half safePeriod = max(abs(Period), 0.001h);
    half phase = (Time / safePeriod + PhaseOffset) * 6.2831853h;
    RawBreath01 = sin(phase) * 0.5h + 0.5h;
    SoftBreath01 = RawBreath01 * RawBreath01 * (3.0h - 2.0h * RawBreath01);
    Value = lerp(MinValue, MaxValue, SoftBreath01);
}

void ScrollUV_float(
    float2 UV,
    float2 Tiling,
    float2 Direction,
    float Amplitude,
    float Time,
    float Period,
    float PhaseOffset,
    out float2 OutUV)
{
    float2 direction = normalize(Direction + float2(0.00001, 0.00001));
    float safePeriod = max(abs(Period), 0.001);
    float raw = sin((Time / safePeriod + PhaseOffset) * 6.28318530718) * 0.5 + 0.5;
    float pingPong = (raw * raw * (3.0 - 2.0 * raw)) * 2.0 - 1.0;
    OutUV = UV * Tiling + direction * (Amplitude * pingPong);
}

void ScrollUV_half(
    half2 UV,
    half2 Tiling,
    half2 Direction,
    half Amplitude,
    half Time,
    half Period,
    half PhaseOffset,
    out half2 OutUV)
{
    half2 direction = normalize(Direction + half2(0.00001h, 0.00001h));
    half safePeriod = max(abs(Period), 0.001h);
    half raw = sin((Time / safePeriod + PhaseOffset) * 6.2831853h) * 0.5h + 0.5h;
    half pingPong = (raw * raw * (3.0h - 2.0h * raw)) * 2.0h - 1.0h;
    OutUV = UV * Tiling + direction * (Amplitude * pingPong);
}

void GradientBreath_float(
    float3 ColorA,
    float3 ColorB,
    float Breath01,
    float EmissionStrength,
    out float3 BaseColor,
    out float3 Emission)
{
    BaseColor = lerp(ColorA, ColorB, Breath01);
    Emission = BaseColor * EmissionStrength;
}

void GradientBreath_half(
    half3 ColorA,
    half3 ColorB,
    half Breath01,
    half EmissionStrength,
    out half3 BaseColor,
    out half3 Emission)
{
    BaseColor = lerp(ColorA, ColorB, Breath01);
    Emission = BaseColor * EmissionStrength;
}

#endif
