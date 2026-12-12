(() => {
  const radiusCorners = ['TL', 'TR', 'BR', 'BL'];
  function validRadius(value) {
    const text = String(value).trim();
    return /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|%))(?:\s+(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)))?$/.test(text) && [...text.matchAll(/(\d+(?:\.\d+)?|\.\d+)(?:px|%)/g)].every(([, amount]) => Number.isFinite(Number(amount)) && Number(amount) <= 3000);
  }
  function radiusPixels(value, width, height) {
    const parts = String(value).trim().split(/\s+/);
    const pair = parts.length === 1 ? [parts[0], parts[0]] : parts;
    return pair.map((part, index) => {
      const match = /^(\d+(?:\.\d+)?|\.\d+)(px|%)?$/.exec(part);
      if (!match) return 0;
      const amount = Number(match[1]);
      return match[2] === '%' ? amount * (index ? height : width) / 100 : amount;
    });
  }
  function roundedRectPath(rect, radii) {
    const [tl, tr, br, bl] = radii;
    const limit = (extent, sum) => sum > 0 ? extent / sum : 1;
    const factor = Math.min(1,
      limit(rect.width, tl.x + tr.x), limit(rect.width, bl.x + br.x),
      limit(rect.height, tl.y + bl.y), limit(rect.height, tr.y + br.y));
    const r = radii.map(value => ({ x: value.x * factor, y: value.y * factor }));
    const n = value => Number((Math.abs(value) < 0.00001 ? 0 : value).toFixed(4));
    const [a, b, c, d] = r, { x, y, width, height } = rect;
    return `M ${n(x + a.x)} ${n(y)} H ${n(x + width - b.x)} A ${n(b.x)} ${n(b.y)} 0 0 1 ${n(x + width)} ${n(y + b.y)} V ${n(y + height - c.y)} A ${n(c.x)} ${n(c.y)} 0 0 1 ${n(x + width - c.x)} ${n(y + height)} H ${n(x + d.x)} A ${n(d.x)} ${n(d.y)} 0 0 1 ${n(x)} ${n(y + height - d.y)} V ${n(y + a.y)} A ${n(a.x)} ${n(a.y)} 0 0 1 ${n(x + a.x)} ${n(y)} Z`;
  }
  function clean(style) {
    const result = {};
    for (const field of ['x', 'y']) {
      const value = Number(style?.[field] ?? 0);
      if (Number.isFinite(value) && value >= -3000 && value <= 3000 && value !== 0) result[field] = value;
    }
    const size = Number(style?.iconSize);
    if (Number.isFinite(size) && size >= 8 && size <= 300) result.iconSize = size;
    const shapeSize = Number(style?.shapeSize);
    if (Number.isFinite(shapeSize) && shapeSize >= 8 && shapeSize <= 500) result.shapeSize = shapeSize;
    for (const field of ['vectorWidth','vectorHeight']) { const value=Number(style?.[field]); if(Number.isFinite(value)&&value>=1&&value<=3000)result[field]=value; }
    if (Number.isInteger(style?.stackOrder) && style.stackOrder >= 0 && style.stackOrder <= 10000) result.stackOrder = style.stackOrder;
    if (/^#[\da-f]{6}$/i.test(style?.shapeFill || '')) result.shapeFill = style.shapeFill;
    if (/^#[\da-f]{6}$/i.test(style?.shapeBorder || '')) result.shapeBorder = style.shapeBorder;
    for (const field of ['shapeFillNone', 'shapeStrokeNone']) if (style?.[field] === true) result[field] = true;
    for (const field of ['shapeFillOpacity', 'shapeStrokeOpacity']) { const value = Number(style?.[field]); if (Number.isFinite(value) && value >= 0 && value <= 1) result[field] = value; }
    const strokeWidth = Number(style?.shapeStrokeWidth); if (Number.isFinite(strokeWidth) && strokeWidth >= 0 && strokeWidth <= 300) result.shapeStrokeWidth = strokeWidth;
    if (['solid', 'dashed', 'dotted'].includes(style?.shapeStrokeStyle)) result.shapeStrokeStyle = style.shapeStrokeStyle;
    for (const corner of radiusCorners) if (validRadius(style?.[`shapeRadius${corner}`])) result[`shapeRadius${corner}`] = String(style[`shapeRadius${corner}`]).trim();
    if (style?.shapeDeleted === true) result.shapeDeleted = true;
    if (style?.deleted === true) result.deleted = true;
    return result;
  }

  function iconScale(size, baseSize) { return baseSize > 0 ? size / baseSize : 1; }
  function textResizeOffsets(style, baselineRect, targetRect, scale) {
    const factor = Number(scale);
    if (!Number.isFinite(factor) || factor <= 0) return null;
    return {
      x: (style?.x || 0) + (targetRect.left - baselineRect.left) / factor,
      y: (style?.y || 0) + (targetRect.top - baselineRect.top) / factor
    };
  }
  function setInline(node, name, value, priority = '') {
    if (node.style.setProperty) {
      if (value) node.style.setProperty(name, value, priority);
      else node.style.removeProperty(name);
    } else node.style[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value || '';
  }

  function colorWithOpacity(value, opacity) {
    if (opacity === undefined || opacity >= 1) return value;
    const hex = /^#([\da-f]{6})$/i.exec(value || '');
    if (hex) return `rgba(${parseInt(hex[1].slice(0,2),16)}, ${parseInt(hex[1].slice(2,4),16)}, ${parseInt(hex[1].slice(4,6),16)}, ${opacity})`;
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value || '');
    return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${opacity})` : value;
  }

  // Native shapes use a 100 × 100 viewBox. Measure each edge in display pixels
  // so horizontal and vertical scaling do not change the requested inset.
  function roundedPolygonPath(kind, radius, width, height) {
    const points = kind === 'triangle' ? [[50,0],[100,100],[0,100]]
      : [[50,0],[61,34],[100,36],[68,58],[78,100],[50,75],[20,100],[32,58],[0,36],[39,34]];
    const corners = points.map(([x,y],i) => {
      function toward([u,v]) {
        const length = Math.hypot((u-x)*width/100,(v-y)*height/100);
        const t = Math.min(.5,radius/length);
        return [x+(u-x)*t,y+(v-y)*t].map(n=>+n.toFixed(4)).join(' ');
      }
      const a=toward(points[(i+points.length-1)%points.length]), b=toward(points[(i+1)%points.length]);
      return (i?'L':'M')+a+' Q'+x+' '+y+' '+b;
    });
    return corners.join(' ')+' Z';
  }
  function paint(entry, style) {
    if (!entry) return;
    entry.node.style.visibility = style.deleted ? 'hidden' : entry.originalVisibility;
    if (style.stackOrder === undefined) {
      setInline(entry.node, 'position', entry.originalPosition, entry.originalPositionPriority);
      setInline(entry.node, 'z-index', entry.originalZIndex, entry.originalZIndexPriority);
    } else {
      if (entry.position === 'static') entry.node.style.setProperty('position', 'relative', 'important');
      entry.node.style.setProperty('z-index', String(style.stackOrder), 'important');
    }
    const x = style.x || 0, y = style.y || 0;
    if (entry.inline) {
      const moved = x || y;
      if ((moved || style.stackOrder !== undefined) && entry.position === 'static') setInline(entry.node, 'position', 'relative', style.stackOrder === undefined ? '' : 'important');
      else setInline(entry.node, 'position', entry.originalPosition, entry.originalPositionPriority);
      entry.node.style.left = moved && entry.xSide === 'left' ? `calc(${entry.baseX} + ${x}px)` : entry.originalLeft;
      entry.node.style.right = moved && entry.xSide === 'right' ? `calc(${entry.baseX} + ${-x}px)` : entry.originalRight;
      entry.node.style.top = moved && entry.ySide === 'top' ? `calc(${entry.baseY} + ${y}px)` : entry.originalTop;
      entry.node.style.bottom = moved && entry.ySide === 'bottom' ? `calc(${entry.baseY} + ${-y}px)` : entry.originalBottom;
      return;
    }
    const base = entry.baseTranslate ? entry.baseTranslate.split(/\s+/) : [];
    const baseX = base[0] && base[0] !== 'none' ? base[0] : '0px';
    const baseY = base[1] || '0px';
    entry.node.style.translate = x || y ? `calc(${baseX} + ${x}px) calc(${baseY} + ${y}px)` : entry.originalTranslate;
    if (entry.vectorShape) {
      entry.node.style.scale=entry.icon && style.iconSize && !style.vectorWidth && !style.vectorHeight ? String(iconScale(style.iconSize,entry.baseIconSize)) : entry.originalScale;
      entry.node.style.width=style.vectorWidth?`${style.vectorWidth}px`:entry.originalWidth;
      entry.node.style.height=style.vectorHeight?`${style.vectorHeight}px`:entry.originalHeight;
      if(style.vectorWidth||style.vectorHeight)entry.node.setAttribute('preserveAspectRatio','none');
      else if(entry.originalPreserveAspectRatio===null)entry.node.removeAttribute('preserveAspectRatio');
      else entry.node.setAttribute('preserveAspectRatio',entry.originalPreserveAspectRatio);
    } else if (entry.shape && style.vectorWidth && style.vectorHeight) {
      entry.node.style.width=`${style.vectorWidth}px`;entry.node.style.height=`${style.vectorHeight}px`;
      entry.node.style.scale=style.shapeSize?String(iconScale(style.shapeSize,entry.baseIconSize)):entry.originalScale;
    } else if (entry.shape) {
      entry.node.style.width=entry.originalWidth;entry.node.style.height=entry.originalHeight;
      entry.node.style.scale=style.shapeSize?String(iconScale(style.shapeSize,entry.baseIconSize)):entry.originalScale;
    } else if (entry.icon) entry.node.style.scale = style.iconSize ? String(iconScale(style.iconSize, entry.baseIconSize)) : entry.originalScale;
    if (entry.shape) {
      const fill = style.shapeDeleted || style.shapeFillNone ? 'transparent' : style.shapeFill || (entry.vectorShape ? entry.originalShapeFill : entry.originalBackgroundColor) || entry.defaultShapeFill;
      const stroke = style.shapeDeleted || style.shapeStrokeNone ? 'transparent' : style.shapeBorder || (entry.vectorShape ? entry.originalShapeBorder : entry.originalBorderColor) || entry.defaultShapeBorder;
      if(entry.vectorShape){
        entry.node.style.fill=fill;
        entry.node.style.stroke=stroke;
        entry.node.style.fillOpacity=style.shapeFillOpacity===undefined?(entry.originalFillOpacity||''):String(style.shapeFillOpacity);
        entry.node.style.strokeOpacity=style.shapeStrokeOpacity===undefined?(entry.originalStrokeOpacity||''):String(style.shapeStrokeOpacity);
        entry.node.style.strokeWidth=style.shapeStrokeWidth===undefined?(entry.originalStrokeWidthStyle||''):`${style.shapeStrokeWidth}px`;
        entry.node.style.strokeDasharray=style.shapeStrokeStyle===undefined?(entry.originalStrokeDasharray||''):style.shapeStrokeStyle==='solid'?'none':style.shapeStrokeStyle==='dashed'?'6 4':'1 3';
        entry.node.style.strokeLinecap=style.shapeStrokeStyle===undefined?(entry.originalStrokeLinecap||''):style.shapeStrokeStyle==='dotted'?'round':'';
        for(const paintNode of entry.shapePaintNodes||[]){const {node,original}=paintNode;node.style.fill=style.shapeFillNone||style.shapeDeleted?'transparent':style.shapeFill||original.fill||'';node.style.stroke=style.shapeStrokeNone||style.shapeDeleted?'transparent':style.shapeBorder||original.stroke||'';node.style.fillOpacity=style.shapeFillOpacity===undefined?(original.fillOpacity||''):String(style.shapeFillOpacity);node.style.strokeOpacity=style.shapeStrokeOpacity===undefined?(original.strokeOpacity||''):String(style.shapeStrokeOpacity);node.style.strokeWidth=style.shapeStrokeWidth===undefined?(original.strokeWidth||''):`${style.shapeStrokeWidth}px`;node.style.strokeDasharray=style.shapeStrokeStyle===undefined?(original.strokeDasharray||''):style.shapeStrokeStyle==='solid'?'none':style.shapeStrokeStyle==='dashed'?'6 4':'1 3';node.style.strokeLinecap=style.shapeStrokeStyle===undefined?(original.strokeLinecap||''):style.shapeStrokeStyle==='dotted'?'round':'';}
      } else {
        entry.node.style.backgroundColor = colorWithOpacity(fill, style.shapeFillOpacity);
        entry.node.style.borderColor = colorWithOpacity(stroke, style.shapeStrokeOpacity);
        entry.node.style.borderWidth=style.shapeStrokeWidth===undefined?(entry.originalBorderWidth||''):`${style.shapeStrokeWidth}px`;
        entry.node.style.borderStyle=style.shapeStrokeStyle===undefined?(entry.originalBorderStyle||''):style.shapeStrokeStyle==='solid'?'solid':style.shapeStrokeStyle==='dashed'?'dashed':'dotted';
        entry.node.style.boxSizing=style.shapeStrokeWidth===undefined?(entry.originalBoxSizing||''):'border-box';
      }
    }
    if (entry.radiusShape) {
      const radii = radiusCorners.map((corner, index) => style[`shapeRadius${corner}`] || entry.radiusSource()[index]);
      const shorthand = values => {
        const pairs = values.map(value => value.trim().split(/\s+/));
        return `${pairs.map(pair => pair[0]).join(' ')} / ${pairs.map(pair => pair[1] || pair[0]).join(' ')}`;
      };
      const overridden = radiusCorners.some(corner => style[`shapeRadius${corner}`]);
      if (entry.polygon) {
        const {kind,path,original}=entry.polygon, css=getComputedStyle(entry.node);
        const radius=parseFloat(style.shapeRadiusTL);
        const sharp=kind==='triangle'?'M50 0 100 100H0Z':'M50 0 61 34 100 36 68 58 78 100 50 75 20 100 32 58 0 36 39 34Z';
        path.setAttribute('d',!overridden?original:radius>0?roundedPolygonPath(kind,radius,parseFloat(css.width)||100,parseFloat(css.height)||100):sharp);
      } else if (!entry.vectorRectangle) {
        if (overridden) entry.node.style.borderRadius = shorthand(radii);
        else {
          entry.node.style.borderRadius = entry.originalBorderRadius;
          if (!entry.originalBorderRadius) for (const [name, value] of Object.entries(entry.originalRadiusStyles)) entry.node.style[name] = value;
        }
      } else if (!overridden && entry.originalShapeChild?.tagName.toLowerCase() === 'rect' && entry.svgRectanglePath) {
        entry.node.replaceChild(entry.originalShapeChild, entry.node.firstElementChild);
        entry.svgRectanglePath = false;
        entry.node.style.borderRadius = entry.originalBorderRadius;
      } else if (entry.svgRectanglePath || entry.svgRectangleMetadata || overridden) {
        const svg = entry.node, child = svg.firstElementChild;
        const view = (svg.getAttribute('viewBox') || '0 0 100 100').trim().split(/[ ,]+/).map(Number);
        const box = entry.rectGeometry();
        const cssWidth = parseFloat(getComputedStyle(svg).width) || svg.getBoundingClientRect().width;
        const cssHeight = parseFloat(getComputedStyle(svg).height) || svg.getBoundingClientRect().height;
        const sx = cssWidth / (view[2] || 100), sy = cssHeight / (view[3] || 100);
        const pathRadii = radii.map(value => { const [px, py] = radiusPixels(value, cssWidth, cssHeight); return { x: px / sx, y: py / sy }; });
        const d = roundedRectPath(box, pathRadii);
        if (child === entry.originalShapeChild && child.tagName.toLowerCase() === 'rect') {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          for (const name of ['fill','stroke','stroke-width','vector-effect','class','data-editor-id']) if (child.hasAttribute(name)) path.setAttribute(name, child.getAttribute(name));
          svg.replaceChild(path, child);
          entry.svgRectanglePath = true;
        }
        const visible = svg.firstElementChild;
        if (visible?.tagName.toLowerCase() === 'path') {
          // The source rect retains the paint state while its rounded path is visible.
          if (entry.originalShapeChild?.tagName.toLowerCase() === 'rect') visible.style.cssText = entry.originalShapeChild.style.cssText;
          visible.setAttribute('d', d);
        }
        svg.style.borderRadius = shorthand(radii);
      } else entry.node.style.borderRadius = entry.originalBorderRadius;
    }
  }

  window.naiLayoutStyleState = { clean, paint, iconScale, textResizeOffsets, validRadius, radiusPixels, roundedRectPath, roundedPolygonPath };
  console.assert(clean({ x: Infinity, y: 12, iconSize: 301 }).x === undefined && clean({ x: 4, iconSize: 28 }).iconSize === 28, 'Layout style range normalization');
  console.assert(iconScale(56, 28) === 2 && iconScale(28, 0) === 1, 'Icon handle preserves uniform scale');
})();
