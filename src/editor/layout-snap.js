(() => {
  function nearestSnap(anchors, targets, threshold, enabled = true) {
    if (!enabled) return null;
    let nearest = null;
    for (const anchor of anchors) for (const target of targets) {
      const delta = target - anchor;
      if (Math.abs(delta) <= threshold && (!nearest || Math.abs(delta) < Math.abs(nearest.delta))) nearest = { delta, target };
    }
    return nearest;
  }

  function snapAxisEnabled(enabled, locked) { return enabled && !locked; }

  function gapSnap(axis, moving, targets, threshold) {
    const start = axis === 'x' ? 'left' : 'top', end = axis === 'x' ? 'right' : 'bottom';
    const crossStart = axis === 'x' ? 'top' : 'left', crossEnd = axis === 'x' ? 'bottom' : 'right';
    const peers = targets.filter(rect => rect[crossEnd] > moving[crossStart] && rect[crossStart] < moving[crossEnd]);
    const left = peers.filter(rect => rect[end] <= moving[start]).sort((a, b) => b[end] - a[end]);
    const right = peers.filter(rect => rect[start] >= moving[end]).sort((a, b) => a[start] - b[start]);
    const leftFar = left[0] && left.find((rect, index) => index > 0 && rect[end] <= left[0][start] && rect[crossEnd] > left[0][crossStart] && rect[crossStart] < left[0][crossEnd]);
    const rightFar = right[0] && right.find((rect, index) => index > 0 && rect[start] >= right[0][end] && rect[crossEnd] > right[0][crossStart] && rect[crossStart] < right[0][crossEnd]);
    const width = moving[end] - moving[start];
    let nearest = null;
    function consider(delta, gap, segments, crossRects) {
      const commonStart = Math.max(...crossRects.map(rect => rect[crossStart]));
      const commonEnd = Math.min(...crossRects.map(rect => rect[crossEnd]));
      if (gap <= 0 || commonEnd <= commonStart || Math.abs(delta) > threshold) return;
      if (!nearest || Math.abs(delta) < Math.abs(nearest.delta)) nearest = { axis, delta, gap, segments, cross: (commonStart + commonEnd) / 2 };
    }
    if (left[0] && right[0]) {
      const desiredStart = (left[0][end] + right[0][start] - width) / 2;
      const gap = desiredStart - left[0][end];
      consider(desiredStart - moving[start], gap, [[left[0][end], desiredStart], [desiredStart + width, right[0][start]]], [left[0], moving, right[0]]);
    }
    if (left[0] && leftFar) {
      const gap = left[0][start] - leftFar[end];
      const desiredStart = left[0][end] + gap;
      consider(desiredStart - moving[start], gap, [[leftFar[end], left[0][start]], [left[0][end], desiredStart]], [leftFar, left[0], moving]);
    }
    if (right[0] && rightFar) {
      const gap = rightFar[start] - right[0][end];
      const desiredStart = right[0][start] - gap - width;
      consider(desiredStart - moving[start], gap, [[desiredStart + width, right[0][start]], [right[0][end], rightFar[start]]], [moving, right[0], rightFar]);
    }
    return nearest;
  }

  function resolveAxisSnap(move, minMove, maxMove, aligned, gap) {
    let gapChosen = false;
    let guideTarget = null;
    if (gap && (!aligned || Math.abs(gap.delta) < Math.abs(aligned.delta))) {
      const proposed = move + gap.delta;
      const clamped = Math.max(minMove, Math.min(maxMove, proposed));
      if (Math.abs(proposed - clamped) < .001) { move = clamped; gapChosen = true; }
    }
    if (!gapChosen && aligned) {
      const proposed = move + aligned.delta;
      const clamped = Math.max(minMove, Math.min(maxMove, proposed));
      if (Math.abs(proposed - clamped) < .001) { move = clamped; guideTarget = aligned.target; }
    }
    return { move, gapChosen, guideTarget };
  }

  function snapRectGeometry(rect, options = {}) {
    const { xSnap = null, ySnap = null, resizeX = null, resizeY = null, aspectRatio = null, limits = {} } = options;
    const result = { ...rect };
    let guideX = xSnap, guideY = ySnap;
    const xDirection = resizeX === 'left' ? -1 : 1, yDirection = resizeY === 'top' ? -1 : 1;
    if (aspectRatio && resizeX && resizeY && (xSnap || ySnap)) {
      const candidates = [];
      if (xSnap) candidates.push({ delta:(xSnap.delta / xDirection), axis:'x' });
      if (ySnap) candidates.push({ delta:(ySnap.delta / yDirection) * aspectRatio, axis:'y' });
      candidates.sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta));
      const chosen = candidates[0];
      const width = rect.width + chosen.delta, height = width / aspectRatio;
      result.width = width; result.height = height;
      result.left = resizeX === 'left' ? rect.left + rect.width - width : rect.left;
      result.top = resizeY === 'top' ? rect.top + rect.height - height : rect.top;
      if (chosen.axis === 'x') guideY = null; else guideX = null;
    } else {
      if (resizeX === 'left' && xSnap) { result.left += xSnap.delta; result.width -= xSnap.delta; }
      else if (resizeX === 'right' && xSnap) result.width += xSnap.delta;
      else if (!resizeX && xSnap) result.left += xSnap.delta;
      if (resizeY === 'top' && ySnap) { result.top += ySnap.delta; result.height -= ySnap.delta; }
      else if (resizeY === 'bottom' && ySnap) result.height += ySnap.delta;
      else if (!resizeY && ySnap) result.top += ySnap.delta;
    }
    const { minLeft = -Infinity, maxRight = Infinity, minTop = -Infinity, maxBottom = Infinity, maxWidth = Infinity, maxHeight = Infinity } = limits;
    const valid = Number.isFinite(result.left) && Number.isFinite(result.top) && result.width >= 1 && result.height >= 1 &&
      result.width <= maxWidth + .001 && result.height <= maxHeight + .001 && result.left >= minLeft - .001 && result.left + result.width <= maxRight + .001 && result.top >= minTop - .001 && result.top + result.height <= maxBottom + .001;
    if (!valid) return { rect:{ ...rect }, guideX:null, guideY:null };
    return { rect:result, guideX, guideY };
  }

  window.naiLayoutSnap = { nearestSnap, snapAxisEnabled, gapSnap, resolveAxisSnap, snapRectGeometry };

  console.assert(nearestSnap([100], [105], 6)?.delta === 5 && nearestSnap([100], [107], 6) === null, 'Snap distance threshold');
  console.assert(nearestSnap([40, 50, 60], [50], 6)?.target === 50, 'Center alignment snap');
  console.assert(nearestSnap([100], [100], 6, false) === null && !snapAxisEnabled(true, true), 'Snap toggle and axis lock');
  const betweenGap = gapSnap('x', { left: 42, right: 62, top: 0, bottom: 10 }, [{ left: 0, right: 20, top: 0, bottom: 10 }, { left: 80, right: 100, top: 0, bottom: 10 }], 6);
  const repeatedGap = gapSnap('x', { left: 64, right: 84, top: 0, bottom: 10 }, [{ left: 0, right: 20, top: 0, bottom: 10 }, { left: 30, right: 50, top: 0, bottom: 10 }], 6);
  console.assert(betweenGap?.delta === -2 && betweenGap.segments.length === 2 && repeatedGap?.delta === -4, 'Between and repeated equal-gap snap');
  console.assert(resolveAxisSnap(0, -5, 5, { delta: 3, target: 10 }, { delta: 2 }).gapChosen && resolveAxisSnap(0, -5, 5, { delta: 2, target: 10 }, { delta: 3 }).guideTarget === 10, 'Movement snap priority');
  console.assert(resolveAxisSnap(0, -1, 1, { delta: 2, target: 10 }, null).guideTarget === null, 'Movement snap boundary clamp');
  const ratioX = snapRectGeometry({left:20,top:20,width:100,height:50},{xSnap:{delta:4,target:124},ySnap:null,resizeX:'right',resizeY:'bottom',aspectRatio:2});
  const ratioY = snapRectGeometry({left:20,top:20,width:100,height:50},{xSnap:null,ySnap:{delta:-3,target:67},resizeX:'right',resizeY:'bottom',aspectRatio:2});
  const nw = snapRectGeometry({left:20,top:20,width:100,height:50},{xSnap:{delta:-4,target:16},ySnap:{delta:-2,target:18},resizeX:'left',resizeY:'top'});
  const invalidRatio = snapRectGeometry({left:20,top:20,width:2,height:1},{xSnap:{delta:-3,target:-1},resizeX:'right',resizeY:'bottom',aspectRatio:2});
  console.assert(ratioX.rect.width===104&&ratioX.rect.height===52&&!ratioX.guideY&&ratioY.rect.width===94&&ratioY.rect.height===47&&!ratioY.guideX&&nw.rect.left===16&&nw.rect.top===18&&nw.rect.width===104&&nw.rect.height===52&&invalidRatio.rect.width===2&&!invalidRatio.guideX,'Rect snapping supports one-axis ratio, anchored NW resize, and hides invalid edge snaps');
})();
